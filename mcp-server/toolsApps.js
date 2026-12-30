// Tools for Investments, Fitness, Goals, Events and Saúde beyond the basics in tools.js.
// Registered by buildServer with the same `tool` wrapper; changes only when canWrite.
const { z } = require('zod');
const { InputError, st } = require('./lib');
const iw = require('./investmentWrites');
const im = require('./investmentManage');
const fx = require('./fitnessExtras');
const gw = require('./goalsWrites');
const hw = require('./hobbiesWrites');
const { COST_EVERY } = require('./hobbyCosts');
const ip = require('./investmentPlan');
const { FILE_INPUTS, FILE_META, checkGiven, saveFiles, showImage } = require('./chatFiles');

const ymd = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/);
const ym = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).describe('YYYY-MM');
const id = z.string().min(1).max(200);
const name = z.string().min(1).max(200);
const note = z.string().max(1000);
const enc = encodeURIComponent;
const NEW_OR_EDIT = ' Without an id it creates one; with an id it changes only the fields given. null clears an optional field.';

const EVENT_STATUSES = ['interested', 'going', 'visited', 'dismissed'];
const DISMISS_REASONS = ['not_my_type', 'too_far', 'bad_date', 'already_know', 'bad_info'];
const EVENT_CATEGORIES = ['sports', 'music', 'theater', 'comedy', 'professional', 'government', 'culture', 'tour', 'workshop', 'gastronomy', 'other'];

function registerApps({ tool, READ, WRITE, canWrite, backends, readInvestments, investmentWrite, fitnessWrite, goalsWrite, goalsWriteAndFiles, readGoals, actor, readFinance, now }) {
  const IDEMPOTENT = { ...WRITE, idempotentHint: true };
  const DESTRUCTIVE = { ...WRITE, destructiveHint: true };

  tool(
    'investment_wallet_returns',
    { title: 'Investments: wallet returns', description: 'The figures Investments last published per wallet for its planner: current value, contributions and return, by currency. As fresh as the last time the wallet was opened in the app.', annotations: READ },
    async () => ({ byWallet: st(await readInvestments(), 'investment-wallet-plan-inputs').byScope || {} })
  );
  tool(
    'investment_plan',
    {
      title: 'Investments: plan (where a wallet is going)',
      description: 'The Plan page: each wallet projected forward from its value today, its usual monthly deposit and its own return, or the figures the person typed instead; per year, with pessimistic and optimistic lines, and when a target is reached. Amounts in the currency they are under.',
      inputSchema: { scopeKey: id.optional().describe('One wallet (or caixinha); default all') },
      annotations: READ,
    },
    async (a) => ip.planView(await readInvestments(), a, now().date)
  );
  tool(
    'goals_view_image',
    { title: 'Goals: look at an attached image', description: 'Returns one image attached to a goal, to look at it. attachmentId from the attachments of goals_outline.', inputSchema: { goalId: id, attachmentId: id }, annotations: READ },
    async (a) => {
      const f = gw.findFile(await readGoals(a), a);
      return showImage(backends, actor(a), 'goals', { id: f.fileId, mime: f.mimeType, name: f.name });
    }
  );
  tool(
    'events_profile',
    { title: 'Events: taste profile and cities', description: 'What Event Scout has learned (likes, dislikes, weight of each tag, distance tolerated) and the cities it searches.', annotations: READ },
    async () => {
      const [profile, cities] = await Promise.all([backends.eventsApi('GET', '/api/profile'), backends.eventsApi('GET', '/api/cities')]);
      return { ...profile, cities };
    }
  );

  if (!canWrite) return;

  // ── Investments ──
  tool(
    'investment_set_plan',
    {
      title: 'Investments: set the plan\'s figures',
      description: 'Types figures on the Plan page for one wallet and currency (from investment_plan) in place of the wallet\'s own; the answer is the new projection. Only the ones given change, null goes back to the wallet\'s own. Nothing is bought or moved.',
      inputSchema: {
        scopeKey: id, currency: z.string().regex(/^[A-Z]{3}$/).describe('One of the wallet\'s byCurrency'),
        monthly: z.number().min(0).max(1_000_000_000).nullable().optional().describe('Put in each month, in that currency'),
        ratePct: z.number().min(-99).max(1000).nullable().optional().describe('Return per year: 10 = 10%'),
        years: z.number().int().min(1).max(50).nullable().optional(),
        target: z.number().min(0).max(1_000_000_000_000).nullable().optional().describe('The value to reach'),
      },
      annotations: IDEMPOTENT,
    },
    async (a) => investmentWrite((data) => ip.setPlan(data, a, now().date))
  );
  tool(
    'investment_update_transaction',
    {
      title: 'Investments: edit a transaction',
      description: 'Changes a transaction. A trade booked with its cash / commission / stablecoin legs, or a transfer, keeps them in step (date, wallet, amount, price). null clears an optional field.',
      inputSchema: { transactionId: id, date: ymd.optional(), transactionType: z.enum(iw.TYPES).optional(), assetId: id.optional(), walletId: id.optional(), caixinhaId: id.nullable().optional(), amount: z.number().positive().optional(), rateUSD: z.number().min(0).optional(), currency: z.enum(im.CURRENCIES).optional(), note: note.nullable().optional(), sourceAssetId: id.nullable().optional() },
      annotations: IDEMPOTENT,
    },
    async (a) => investmentWrite((data) => im.updateTransaction(data, a))
  );
  tool(
    'investment_transfer',
    { title: 'Investments: move between wallets or caixinhas', description: 'Moves an asset from one wallet to another, or cash between the caixinhas of a wallet (leave a caixinha id out for the main balance). Nothing is bought or sold.', inputSchema: { assetId: id, amount: z.number().positive().describe('Quantity'), fromWalletId: id, toWalletId: id.optional().describe('Default: the same wallet'), fromCaixinhaId: id.optional(), toCaixinhaId: id.optional(), date: ymd.optional() }, annotations: WRITE },
    async (a) => investmentWrite((data) => im.transfer(data, { ...a, date: a.date || now().date }))
  );
  tool(
    'investment_reassign_wallet',
    { title: 'Investments: correct an asset\'s wallet', description: 'Fixes a wrong wallet: every transaction of an asset in one wallet is rewritten to another, as if it had always been there. For a real move use investment_transfer. Confirm first.', inputSchema: { assetId: id, fromWalletId: id, toWalletId: id }, annotations: DESTRUCTIVE },
    async (a) => investmentWrite((data) => im.reassign(data, a))
  );
  tool(
    'investment_save_wallet',
    { title: 'Investments: add or edit a wallet', description: 'A wallet: name, the currency it deals in, hidden (kept out of the summaries).' + NEW_OR_EDIT, inputSchema: { walletId: id.optional(), name: name.optional(), defaultCurrency: z.enum(im.CURRENCIES).nullable().optional(), hidden: z.boolean().optional() }, annotations: WRITE },
    async (a) => investmentWrite((data) => im.saveWallet(data, a))
  );
  tool(
    'investment_save_caixinha',
    { title: 'Investments: add or rename a caixinha', description: 'A named pot of cash inside a wallet. Move money into it with investment_transfer.', inputSchema: { walletId: id, caixinhaId: id.optional(), name }, annotations: WRITE },
    async (a) => investmentWrite((data) => im.saveCaixinha(data, a))
  );
  tool(
    'investment_set_staking',
    { title: 'Investments: set a staking position', description: 'How much of an asset is staked, where, and its unlock period (one position per asset). null clears an optional field.', inputSchema: { assetId: id, stakedAmount: z.number().min(0).optional(), unlockDays: z.number().int().min(0).max(3650).optional(), platform: name.nullable().optional(), walletId: id.nullable().optional(), note: note.nullable().optional() }, annotations: IDEMPOTENT },
    async (a) => investmentWrite((data) => im.setStaking(data, a, now().date))
  );
  tool(
    'investment_save_income',
    { title: 'Investments: add or edit income', description: 'A month\'s income in USD, the base of the investment-rate chart.' + NEW_OR_EDIT, inputSchema: { recordId: id.optional(), month: ym.optional(), amountUSD: z.number().positive().max(10_000_000).optional(), note: note.nullable().optional() }, annotations: WRITE },
    async (a) => investmentWrite((data) => im.saveIncome(data, a))
  );
  tool(
    'investment_delete',
    { title: 'Investments: delete something', description: 'Deletes by kind and id: a transaction goes with every leg booked with it; a caixinha\'s money returns to the main balance; a wallet or asset must have no transactions; staking takes the asset or position id. Always confirm first.', inputSchema: { kind: z.enum(im.DELETE_KINDS), id }, annotations: DESTRUCTIVE },
    async (a) => investmentWrite((data) => im.remove(data, a))
  );

  // ── Fitness ──
  tool(
    'fitness_save_supplement',
    { title: 'Fitness: log or edit a supplement', description: 'A supplement taken (creatine, whey, vitamin…) by the person (forPerson).' + NEW_OR_EDIT, inputSchema: { id: id.optional(), name: name.optional(), amount: z.number().positive().max(100_000).optional(), unit: z.enum(['g', 'mg', 'ml', 'scoop']).optional(), date: ymd.optional().describe('Default today'), note: note.nullable().optional() }, annotations: WRITE },
    async ({ forPerson, ...a }) => fitnessWrite({ forPerson }, (data) => fx.saveSupplement(data, a, now().date))
  );
  tool(
    'fitness_delete_supplement',
    { title: 'Fitness: delete a supplement', description: 'Removes one logged supplement. Confirm first.', inputSchema: { id }, annotations: DESTRUCTIVE },
    async (a) => fitnessWrite(a, (data) => fx.deleteSupplement(data, a.id))
  );
  const per100 = (max) => z.number().min(0).max(max);
  tool(
    'fitness_save_recipe',
    {
      title: 'Fitness: add or edit a recipe',
      description: 'A recipe the person (forPerson) can log as food: ingredients in grams with their values per 100 g (ingredients replaces the whole list; all of them together are one portion).' + NEW_OR_EDIT,
      inputSchema: { id: id.optional(), name: name.optional(), servingName: z.string().max(50).nullable().optional().describe('e.g. dose, slice'), note: note.nullable().optional(), ingredients: z.array(z.object({ id: id.optional(), foodId: id.optional().describe('Keep it when editing'), name, grams: z.number().positive().max(10_000), calories: per100(900), protein: per100(100), carbs: per100(100), fat: per100(100) })).min(1).max(50).optional() },
      annotations: WRITE,
    },
    async ({ forPerson, ...a }) => fitnessWrite({ forPerson }, (data) => fx.saveRecipe(data, a))
  );
  tool(
    'fitness_delete_recipe',
    { title: 'Fitness: delete a recipe', description: 'Removes a recipe; food already logged from it stays. Confirm first.', inputSchema: { id }, annotations: DESTRUCTIVE },
    async (a) => fitnessWrite(a, (data) => fx.deleteRecipe(data, a.id))
  );
  tool(
    'fitness_log_recipe',
    { title: 'Fitness: log a recipe eaten', description: 'Logs a saved recipe (id from fitness_profile) as food, by portions (default 1 = all its ingredients) or grams.', inputSchema: { recipeId: id, meal: z.enum(['breakfast', 'lunch', 'dinner', 'snack', 'dessert', 'alcohol', 'other']), portions: z.number().positive().max(50).optional(), grams: z.number().positive().max(10_000).optional(), date: ymd.optional(), note: note.optional() }, annotations: WRITE },
    async (a) => fitnessWrite(a, (data) => fx.logRecipe(data, { ...a, date: a.date || now().date }))
  );

  // ── Goals ──
  tool(
    'goals_save_habit',
    { title: 'Goals: add or edit a habit', description: 'A daily habit of the person (forPerson): type do (something to do) or avoid (something not to do), emoji, colour. Link it to a goal with goals_link_habit.' + NEW_OR_EDIT, inputSchema: { id: id.optional(), name: name.optional(), type: z.enum(['do', 'avoid']).optional(), emoji: z.string().min(1).max(16).optional(), color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional() }, annotations: WRITE },
    async (a) => goalsWrite(a, (data) => gw.saveHabit(data, a, now().date))
  );
  tool(
    'goals_delete_habit',
    { title: 'Goals: delete a habit', description: 'Deletes a habit with all its marks. Confirm with the person first.', inputSchema: { id }, annotations: DESTRUCTIVE },
    async (a) => goalsWrite(a, (data) => gw.deleteHabit(data, a))
  );
  tool(
    'goals_update_time',
    { title: 'Goals: correct logged time', description: 'Changes the minutes, day or note of a time entry (ids in goals_roadmap timeEntries).', inputSchema: { id, minutes: z.number().min(1).max(1440).optional(), date: ymd.optional(), note: note.nullable().optional() }, annotations: IDEMPOTENT },
    async ({ forPerson, ...a }) => goalsWrite({ forPerson }, (data) => gw.updateTime(data, a))
  );
  tool(
    'goals_delete_time',
    { title: 'Goals: delete logged time', description: 'Removes a time entry. Confirm first.', inputSchema: { id }, annotations: DESTRUCTIVE },
    async (a) => goalsWrite(a, (data) => gw.deleteTime(data, a))
  );
  tool(
    'goals_convert_goal',
    { title: 'Goals: turn a goal into a sub-goal', description: 'Puts a goal under another one (goalId, optionally inside its sub-goal parentId) with all its sub-goals, tasks and time. Its links and files are lost, and it can\'t be undone: confirm first.', inputSchema: { id, goalId: id, parentId: id.optional() }, annotations: DESTRUCTIVE },
    async (a) => goalsWriteAndFiles(a, (data) => gw.convertGoal(data, a))
  );
  tool(
    'goals_attach_files',
    {
      title: 'Goals: attach files to a goal',
      description: 'Attaches files (images, PDFs, documents; up to 15 MB each) to a goal\'s materials; only its owner can open them. Pass files the person put in the chat in `files`; or `urls` with public https addresses of files; or small `inline` base64 ones. For a page or video use goals_add_link.',
      inputSchema: { goalId: id, ...FILE_INPUTS },
      _meta: FILE_META,
      annotations: { ...WRITE, openWorldHint: true },
    },
    async ({ files, urls, inline, ...a }) => {
      const given = { files, urls, inline };
      checkGiven(given);
      gw.findGoal(await readGoals(a), a.goalId); // before downloading anything
      const { saved, failed } = await saveFiles(backends, actor(a), 'goals', given, 'file');
      const result = await goalsWrite(a, (data) => gw.addFiles(data, a, saved));
      return failed.length ? { ...result, failed } : result;
    }
  );

  // ── Goals: hobbies ──
  const rating = z.number().int().min(1).max(5);
  const sessionMinutes = z.number().min(1).max(1440);
  const PAYMENTS = z.enum(['keepPayment', 'removePayment']);
  const PAYMENTS_HELP = 'removePayment deletes there the payment made from the hobby, with its unpaid bills from this month on (what is paid stays); keepPayment leaves it there on its own. Ask the person which';
  const hobby = z.object({
    id: id.optional().describe('From goals_hobbies, to edit; without it a new hobby is added'),
    name: name.optional(),
    status: z.enum(hw.STATUSES).optional().describe('active = doing now, return = did it, wants to go back, try = wants to try, past = tried it, no plans. Required for a new one'),
    emoji: z.string().min(1).max(16).optional(),
    color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
    wish: rating.optional().describe('How much the person wants it'),
    energy: z.number().min(0).max(100).optional().describe('% of the person\'s hobby energy it takes or would take'),
    effort: rating.optional(),
    cost: rating.optional().describe('How expensive it is, 1 cheap to 5 expensive'),
    costs: z.array(z.object({
      id: id.optional().describe('From goals_hobbies, to keep or edit it'),
      title: z.string().max(200).optional().describe('What it is for: monthly fee, lessons, gear'),
      amountBRL: z.number().positive().optional().describe('Each payment; only a real figure'),
      every: z.enum(COST_EVERY).optional().describe('session = each time the person goes; quarter = every 3 months, half = every 6'),
      firstOn: ymd.optional().describe('First payment; its day of the month is the day to pay by'),
      lastOn: ymd.nullable().optional().describe('No payment after this month: this is how to stop one'),
      financeCategoryId: id.optional().describe('Also makes it a payment in Finança, in this budget category (finance_reference). Only when the person asks for it'),
      financeBillId: id.optional().describe('It is already a recurring payment in Finança (a recurringTemplates id of finance_reference): follow it, amount and day come from there'),
      disconnectFinance: PAYMENTS.optional().describe('Ends its link with the payment in Finança; the cost itself stays. ' + PAYMENTS_HELP),
    })).max(30).optional().describe('What it really costs; replaces the list, so send the others back with their ids. A new one needs amountBRL, every and firstOn, or financeBillId'),
    leftOutPayments: PAYMENTS.optional().describe('Needed when a cost left out of costs made a payment in Finança. ' + PAYMENTS_HELP),
    startsOn: ymd.nullable().optional().describe('Planned to start on this day (status return or try)'),
    later: z.boolean().optional().describe('true = in the backlog, not now; false takes it out'),
    school: z.object({ name: z.string().max(200), program: z.string().max(200), link: z.string().max(500), contact: z.string().max(200) }).partial().nullable().optional().describe('Where it is done: school or club, course, link, contact; changes only the parts given, "" clears one'),
    health: z.partialRecord(z.enum(hw.HEALTH_AREAS), z.number().int().min(1).max(3)).optional().describe('How much it helps each area, 1–3; replaces the whole set'),
    together: z.enum(hw.TOGETHER).optional().describe('With the partner: no, could, yes = something to do together'),
    rhythm: z.object({ times: z.number().positive().max(100), per: z.enum(['week', 'month']), minutes: sessionMinutes }).optional(),
    slots: z.array(z.object({ id: id.optional(), day: z.number().int().min(0).max(6).describe('0 = Sunday'), time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional(), minutes: sessionMinutes.optional() })).max(50).optional().describe('Fixed places in the week; replaces the list'),
    experience: z.array(z.object({ id: id.optional(), amount: z.number().positive(), unit: z.enum(hw.UNITS), when: z.string().max(100).optional().describe('Free text: "2024", "a few years ago"'), note: note.optional() })).max(50).optional().describe('What was already done; replaces the list'),
    blockers: z.array(z.object({ id: id.optional(), title: name, done: z.boolean().optional(), cost: z.number().min(0).optional().describe('BRL, one time') })).max(50).optional().describe('What has to happen first (buy bikes); replaces the list, so send the others back with their ids'),
    level: z.string().max(200).nullable().optional(),
    target: z.string().max(500).nullable().optional().describe('e.g. "pass the exam"'),
    notes: z.string().max(5000).nullable().optional(),
    linkedGoalId: id.nullable().optional().describe('A goal of the roadmap'),
  });
  tool(
    'goals_save_hobbies',
    {
      title: 'Goals: add or edit hobbies',
      description: 'Adds or edits hobbies of the person (forPerson), several in one call, all or nothing. A new one needs name and status. Leave out whatever the person did not say, never guess it: common hobbies get typical values from the app\'s catalog, and the answer says which. A name already on the list is refused: edit it by its id.' + NEW_OR_EDIT,
      inputSchema: { hobbies: z.array(hobby).min(1).max(50) },
      annotations: WRITE,
    },
    async (a) => {
      const usesFinance = a.hobbies.some((h) => h.costs?.some((c) => c.financeCategoryId || c.financeBillId));
      const context = { finance: usesFinance ? await readFinance() : {}, today: now().date };
      return goalsWrite(a, (data) => hw.saveHobbies(data, a, context));
    }
  );
  tool(
    'goals_delete_hobby',
    { title: 'Goals: delete a hobby', description: 'Deletes a hobby with the record of every time it was done. To keep it as tried before, set status past instead. Payments it made in Finança stay there unless financePayments is removePayment. Confirm with the person first.', inputSchema: { id, financePayments: PAYMENTS.optional().describe('Default keepPayment. ' + PAYMENTS_HELP) }, annotations: DESTRUCTIVE },
    async (a) => goalsWrite(a, (data) => hw.deleteHobby(data, a))
  );
  tool(
    'goals_log_hobby',
    { title: 'Goals: did a hobby', description: 'Records that a hobby (id from goals_hobbies) was done on a day, default today.', inputSchema: { hobbyId: id, date: ymd.optional(), minutes: sessionMinutes.optional() }, annotations: WRITE },
    async (a) => goalsWrite(a, (data) => hw.logSession(data, { ...a, date: a.date || now().date }))
  );
  tool(
    'goals_delete_hobby_session',
    { title: 'Goals: remove a time a hobby was done', description: 'Removes one record of a hobby done (id from goals_hobbies recentSessions). Confirm first.', inputSchema: { id }, annotations: DESTRUCTIVE },
    async (a) => goalsWrite(a, (data) => hw.deleteSession(data, a))
  );
  const weight = z.number().int().min(0).max(3).optional();
  tool(
    'goals_set_hobby_preferences',
    {
      title: 'Goals: room for hobbies',
      description: 'The hours a week and BRL a month the person has for hobbies (null removes the limit), and what matters when ranking what to take up next (0 ignore to 3 most).',
      inputSchema: {
        weeklyHours: z.number().positive().max(168).nullable().optional(),
        monthlyBudgetBRL: z.number().positive().nullable().optional(),
        weights: z.object(Object.fromEntries(hw.FACTORS.map((f) => [f, weight]))).optional(),
      },
      annotations: IDEMPOTENT,
    },
    async (a) => goalsWrite(a, (data) => hw.setPreferences(data, a))
  );

  // ── Events, through Event Scout's own API ──
  const ev = (method, path, body) => backends.eventsApi(method, path, body);
  const savedEvent = (list, eventId) => (Array.isArray(list) ? list : []).find((e) => e.id === eventId);
  const slim = (e) => e && { id: e.id, title: e.title, status: e.status, rating: e.rating, startDate: e.startDate, dismissReason: e.dismissReason };
  tool(
    'events_set_status',
    { title: 'Events: save, plan or dismiss an event', description: 'Marks an event (id from events_list) as interested, going, visited or dismissed (with a reason, which teaches the search).', inputSchema: { id, status: z.enum(EVENT_STATUSES), reason: z.enum(DISMISS_REASONS).optional() }, annotations: IDEMPOTENT },
    async (a) => {
      if (a.reason && a.status !== 'dismissed') throw new InputError('reason goes with status dismissed');
      const change = { status: a.status, ...(a.reason ? { reason: a.reason } : {}) };
      if (savedEvent(await backends.myEvents(), a.id)) return { event: slim(savedEvent(await ev('PATCH', `/api/my-events/${enc(a.id)}/status`, change), a.id)) };
      const found = ((await backends.events())?.events || []).find((e) => e.id === a.id);
      if (!found) throw new InputError(`no event with id "${a.id}" (events_list lists them)`);
      return { event: slim(savedEvent(await ev('POST', '/api/my-events', { ...found, ...change }), a.id)) };
    }
  );
  tool(
    'events_rate',
    { title: 'Events: rate a saved event', description: 'Did they like it? liked true / false, or null to clear. The strongest signal for future suggestions.', inputSchema: { id, liked: z.boolean().nullable() }, annotations: IDEMPOTENT },
    async (a) => ({ event: slim(savedEvent(await ev('POST', `/api/my-events/${enc(a.id)}/rating`, { liked: a.liked }), a.id)) })
  );
  tool(
    'events_add',
    { title: 'Events: add an event by hand', description: 'Adds an event or activity the search did not find. It needs a title and its page (url).', inputSchema: { title: name, url: z.string().url().max(2000), kind: z.enum(['event', 'activity']).optional(), description: z.string().max(5000).optional(), venue: name.optional(), city: name.optional().describe('Default: the first followed city'), uf: z.string().length(2).optional(), startDate: z.string().max(40).optional().describe('ISO date or date-time'), dateLabel: name.optional().describe('When it is not one date, e.g. "every Sunday"'), category: z.enum(EVENT_CATEGORIES).optional(), status: z.enum(EVENT_STATUSES).optional().describe('Also save it with this status') }, annotations: WRITE },
    async ({ status, ...a }) => {
      const event = await ev('POST', '/api/manual-events', a);
      if (status) await ev('POST', '/api/my-events', { ...event, status });
      return { added: event, status };
    }
  );
  tool(
    'events_remove',
    { title: 'Events: remove an event', description: 'Takes an event off the saved list; one added by hand is deleted. Confirm first.', inputSchema: { id }, annotations: DESTRUCTIVE },
    async (a) => {
      const saved = savedEvent(await backends.myEvents(), a.id);
      const manual = a.id.startsWith('manual-') && ((await backends.events())?.events || []).some((e) => e.id === a.id);
      if (!saved && !manual) throw new InputError(`event "${a.id}" is not saved and was not added by hand`);
      if (saved) await ev('DELETE', `/api/my-events/${enc(a.id)}`);
      if (manual) await ev('DELETE', `/api/manual-events/${enc(a.id)}`);
      return { removed: a.id, fromSaved: !!saved, addedByHand: manual };
    }
  );
  tool(
    'events_teach',
    { title: 'Events: teach the taste profile', description: 'Rewrites the learned likes / dislikes text, or nudges one tag up or down (tags and weights in events_profile).', inputSchema: { likes: z.string().max(600).optional(), dislikes: z.string().max(600).optional(), tag: z.string().max(50).optional(), delta: z.number().int().min(-3).max(3).optional() }, annotations: WRITE },
    async (a) => {
      if ((a.tag === undefined) !== (a.delta === undefined)) throw new InputError('tag and delta go together');
      if (a.tag === undefined && a.likes === undefined && a.dislikes === undefined) throw new InputError('nothing to change');
      let profile;
      if (a.tag !== undefined) profile = await ev('POST', '/api/profile/tag', { tag: a.tag, delta: a.delta });
      if (a.likes !== undefined || a.dislikes !== undefined) {
        const { learned = {} } = profile || (await ev('GET', '/api/profile'));
        profile = await ev('PUT', '/api/profile/learned', { likes: a.likes ?? learned.likes ?? '', dislikes: a.dislikes ?? learned.dislikes ?? '' });
      }
      return { learned: profile.learned, tag: profile.tagWeights?.find((t) => t.tag === a.tag) };
    }
  );
  tool(
    'events_set_city',
    { title: 'Events: follow or unfollow a city', description: 'Adds a city to search (id = its IBGE municipality code) or removes one (its found events go too, saved ones stay).', inputSchema: { action: z.enum(['add', 'remove']), id: z.number().int().positive(), name: name.optional(), uf: z.string().regex(/^[A-Z]{2}$/).optional() }, annotations: DESTRUCTIVE },
    async (a) => {
      if (a.action === 'remove') return { cities: await ev('DELETE', `/api/cities/${a.id}`) };
      if (!a.name || !a.uf) throw new InputError('adding a city needs name and uf');
      return { cities: await ev('POST', '/api/cities', { id: a.id, nome: a.name, uf: a.uf }) };
    }
  );

  // ── Saúde, through its own API ──
  const sd = (method, path, body) => backends.saude(method, path, body);
  tool(
    'saude_update_person',
    {
      title: 'Saúde: edit a person\'s health profile',
      description: 'A household person\'s body data and health: conditions (the ids Saúde knows, see existing ones in saude_overview), allergies, regular medicines. Doses and warnings depend on it. health replaces the whole object. null clears a field.',
      inputSchema: { id, name: name.optional(), weightKg: z.number().positive().max(400).nullable().optional(), weightDate: ymd.nullable().optional(), heightCm: z.number().positive().max(250).nullable().optional(), birthYear: z.number().int().min(1900).max(2100).nullable().optional(), gender: z.enum(['male', 'female']).nullable().optional(), bodyFatPct: z.number().positive().max(75).nullable().optional(), health: z.object({ conditions: z.array(z.string().max(60)).max(30).optional(), allergies: z.array(z.string().max(60)).max(30).optional(), regular: z.array(z.object({ medicineId: id.optional(), name: name.optional(), inn: z.string().max(60).optional() })).max(30).optional() }).nullable().optional() },
      annotations: IDEMPOTENT,
    },
    async ({ id: personId, ...rest }) => sd('PATCH', `/api/people/${enc(personId)}`, rest)
  );
  tool(
    'saude_medicine_info',
    { title: 'Saúde: accept, reject or restore medicine info', description: 'For a medicine whose new info waits for review (proposal in saude_overview): accept or reject it. restore brings back an earlier version (version = its index in infoHistory, 0 = the latest).', inputSchema: { id, action: z.enum(['accept', 'reject', 'restore']), version: z.number().int().min(0).max(2).optional() }, annotations: WRITE },
    async (a) => sd('POST', a.action === 'restore' ? `/api/medicines/${enc(a.id)}/history/${a.version ?? 0}/restore` : `/api/medicines/${enc(a.id)}/proposal/${a.action}`)
  );
  tool(
    'saude_delete_document',
    { title: 'Saúde: delete or restore a medical document', description: 'Moves a document to the trash, or brings it back (restore true). Confirm first.', inputSchema: { id, restore: z.boolean().optional() }, annotations: DESTRUCTIVE },
    async (a) => (a.restore ? sd('POST', `/api/documents/${enc(a.id)}/restore`) : sd('DELETE', `/api/documents/${enc(a.id)}`))
  );
  tool(
    'saude_set_expiry_warning',
    { title: 'Saúde: expiry warning', description: 'How many days before its expiry a medicine counts as expiring.', inputSchema: { days: z.number().int().min(1).max(365) }, annotations: IDEMPOTENT },
    async (a) => ({ expiringWithinDays: (await sd('PATCH', '/api/settings', { expiringWithinDays: a.days })).expiringWithinDays })
  );
}

module.exports = { registerApps };
