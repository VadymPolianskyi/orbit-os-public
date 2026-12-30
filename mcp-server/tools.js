// The MCP tools: one McpServer per request, bound to the signed-in person and the scopes
// they granted. Reads are marked readOnlyHint (ChatGPT runs them without asking); the
// few writes need the `write` scope and go through sync-server like any app edit.
const { McpServer } = require('@modelcontextprotocol/sdk/server/mcp.js');
const { z } = require('zod');
const d = require('./data');
const fin = require('./financeInsights');
const fw = require('./fitnessWrites');
const fp = require('./fitnessPlan');
const gw = require('./goalsWrites');
const hw = require('./hobbiesWrites');
const { usesFinance } = require('./hobbyCosts');
const fwr = require('./financeWrites');
const { withTimes } = require('./financeTimes');
const fm = require('./financeManage');
const fuel = require('./fuel');
const iw = require('./investmentWrites');
const im = require('./investmentManage');
const { restoRows, RESTO_NOTE } = require('./financeMonth');
const { planAfter, planAfterSpending } = require('./financePlan');
const { savingsView } = require('./financeSetup');
const { recipeView } = require('./fitnessExtras');
const { registerFinance, paySource } = require('./toolsFinance');
const { registerApps } = require('./toolsApps');
const { registerProjects } = require('./toolsProjects');
const { InputError, RawContent } = require('./lib');
const { taxReference } = require('./market');

const MONTH_OR_DAY = /^\d{4}-\d{2}(-\d{2})?$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const range = {
  from: z.string().regex(MONTH_OR_DAY).optional().describe('First month or day, inclusive: YYYY-MM or YYYY-MM-DD'),
  to: z.string().regex(MONTH_OR_DAY).optional().describe('Last month or day, inclusive: YYYY-MM or YYYY-MM-DD'),
};
const paging = {
  limit: z.number().int().min(1).max(2000).optional().describe('Rows per page (default 500)'),
  offset: z.number().int().min(0).optional().describe('Rows to skip (default 0)'),
};

const READ = { readOnlyHint: true, openWorldHint: false };
const WRITE = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false };

const ok = (value) => ({
  content: [{ type: 'text', text: JSON.stringify(value) }],
});
const fail = (message) => ({ isError: true, content: [{ type: 'text', text: message }] });

/** Today in the household's timezone, for default dates. */
function today(tz = 'America/Sao_Paulo') {
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}

/** The time now (HH:MM) in the household's timezone. */
function timeNow(tz = 'America/Sao_Paulo') {
  return new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date());
}

function buildServer({ backends, person, scopes, people, uploads }) {
  const server = new McpServer(
    { name: 'orbit', title: 'Orbit (household data)', version: '1.0.0' },
    {
      instructions:
        `You are connected to Orbit, the personal dashboard of ${person.name} and their household. ` +
        'Finança (budget, BRL) and Investments (USD) are shared by the household; Fitness and Goals belong to each person; ' +
        'Saúde (medicine cabinet, medical records) and Events are common. Start with the *_reference / overview tools to learn ids, ' +
        "then query with date ranges. " +
        'The household shares this connection: when the person says something is for another household member (e.g. "log this lunch for my wife", "Joyce\'s habit"), pass forPerson with that member\'s id (whoami lists them) to Fitness and Goals tools, and to finance_add_spending / finance_add_planned / finance_log_fuel so the entry says who added it. Never guess: without a clear "for her/him", it is the signed-in person\'s. ' +
        'Finança: "how much is left / can I spend" is finance_month (Resto); plan vs actual finance_budget; debts finance_debts; recurring bills and installments finance_plans; card bills finance_cards; the personal wallets finance_wallet ("my wallet" is the wallet of whoever is speaking); a card in another currency (the Ukrainian card in hryvnia: its debt, spends, payments, interest) finance_foreign_cards and finance_add_foreign_card_movement, never finance_add_spending or the credit card tools; savings finance_savings; shopping list finance_shopping; how much to spend at most per category, and what is left of it, finance_category_plan; vehicles finance_garage; car fuel and km/L finance_fuel. Big plans with stages over months or years (building a house, a trip) are finance_projects and finance_save_project*: they keep their own costs, apart from the budget; photos the person sends for one go through finance_project_attach_files. Filling up the car goes through finance_log_fuel (it also adds the spending to the budget), never finance_add_spending. ' +
        'Planning a month: read finance_category_plan for it (limits, averages, bills already planned, income, open shopping list), include what is on the shopping list, agree the amounts, then finance_set_category_plan. ' +
        'When a spending or planned bill is logged, the answer carries what is left of its category\'s plan: say it, above all when it is over. ' +
        'Money is never counted twice: a card purchase is paid by its fatura, and a wallet spend by the transfer to the wallet. When logging a spending, ask how it was paid if the person did not say and it may be a card or a wallet. ' +
        'Hobbies (what the person does for fun or sport, did before or wants to try) are goals_hobbies and goals_save_hobbies, not habits or goals; send several in one goals_save_hobbies call and leave out what the person did not say. A hobby can be planned for a date (startsOn), put off (later), and carry real costs, which can follow or make a payment in Finança (never add that payment with a finance tool as well). ' +
        'Explain figures with the notes each answer carries. Amounts are in currency units (not cents). ' +
        (scopes.includes('write')
          ? 'Changes are real and seen at once by the whole household: read first to get exact ids, confirm with the person before changing, and always before deleting. Exception: things for the shopping list (finance_add_to_shopping_list) are added at once, without confirming. Not possible here: uploading files or photos (except to a big plan or a goal), Fitness progress photos, paid AI look-ups, app settings and backups.'
          : 'This connection is read-only.'),
    }
  );
  const canWrite = scopes.includes('write');
  const personIds = people.map((p) => p.id);

  // Per-person tools (Fitness, Goals) and who-added-it on Finança take forPerson: the household
  // shares one ChatGPT connection (Joyce's free ChatGPT can't add connectors), so the signed-in
  // person may read and change another household person's data when the chat says it is for them.
  // sync-server is then asked AS that person, so its own rules apply to them as usual.
  const forPerson = z
    .enum(personIds)
    .optional()
    .describe('Only when it is for someone else in the household: their id. Default: the signed-in person.');
  const PER_PERSON = /^(fitness_|goals_)|^finance_(add_(spending|planned|wallet_earning|foreign_card_movement)|send_to_wallet|buy_shopping_item|save_vehicle_expense|log_fuel)$/;
  const actor = (a) => a.forPerson || a.person || person.id;
  const tool = (name, config, handler) =>
    server.registerTool(name, PER_PERSON.test(name) ? { ...config, inputSchema: { ...(config.inputSchema || {}), forPerson } } : config, async (args) => {
      try {
        const answer = await handler(args || {});
        return answer instanceof RawContent ? { content: answer.content } : ok(answer);
      } catch (err) {
        if (err instanceof d.InputError || err.status) return fail(err.message);
        throw err;
      }
    });
  const doc = async (app, scope, as = person.id) => (await backends.readDoc(as, app, scope)).data;
  const fitnessWrite = (a, fn) => backends.updateDoc(actor(a), 'fitness', actor(a), fn);
  const goalsWrite = (a, fn) => backends.updateDoc(actor(a), 'goals', actor(a), fn);
  /** A change that also leaves files with no row: they go to sync-server's trash (30 days) once it is saved. */
  const goalsWriteAndFiles = async (a, fn) => {
    const { fileIds = [], ...result } = await goalsWrite(a, fn);
    for (const f of fileIds) await backends.deleteFile(actor(a), 'goals', f).catch(() => undefined); // the row is gone already
    return result;
  };
  const financeWrite = (fn) =>
    backends.updateDoc(person.id, 'finance', 'shared', (data) => withTimes(data, fn, { date: today(), time: timeNow() }));
  const investmentWrite = (fn) => backends.updateDoc(person.id, 'investment', 'shared', fn);
  /** Today, as the ported rules take it. */
  const now = () => {
    const date = today();
    const [year, month, day] = date.split('-').map(Number);
    return { date, ym: date.slice(0, 7), year, month, day };
  };
  const ctx = () => ({ today: now(), people });

  tool(
    'whoami',
    { title: 'Who am I', description: 'The signed-in person, the household, today\'s date and whether this connection may make changes.', annotations: READ },
    async () => ({
      me: { id: person.id, name: person.name },
      household: people.map(({ id, name }) => ({ id, name })),
      today: today(),
      timezone: 'America/Sao_Paulo',
      canMakeChanges: canWrite,
    })
  );

  // Finança
  tool(
    'finance_reference',
    {
      title: 'Finança: categories and setup',
      description: 'Budget categories and subcategories (with ids), credit cards, caixinhas, savings goals, recurring templates, installment plans, debts, vehicles, shopping list. All amounts in BRL.',
      annotations: READ,
    },
    async () => d.financeReference(await doc('finance', 'shared'))
  );
  tool(
    'finance_months',
    {
      title: 'Finança: month totals',
      description: 'Per month: planned and received salary, planned, spent (paid), quick spending, still to pay, spending by category, savings and Resto. BRL. One month in detail: finance_month.',
      inputSchema: range,
      annotations: READ,
    },
    async (a) => {
      const data = await doc('finance', 'shared');
      const { note, months } = d.financeMonths(data, a);
      const resto = restoRows(data, months.map((m) => m.month), now());
      return {
        note: `${note} ${RESTO_NOTE}`,
        months: months.map((m) => {
          const { restoBRL, plannedSavingsBRL, reallySavedBRL, netIntoCaixinhasBRL, untrackedBRL, status } = resto.get(m.month);
          return { ...m, status, plannedSavingsBRL, reallySavedBRL, netIntoCaixinhasBRL, restoBRL, untrackedBRL };
        }),
      };
    }
  );
  tool(
    'finance_entries',
    {
      title: 'Finança: budget entries',
      description: 'Individual budget entries (bills, spending, card charges, installments) with category, planned/actual amount (BRL), paid status and who added it. Newest first, paginated.',
      inputSchema: {
        ...range,
        categoryId: z.string().optional(),
        subcategoryId: z.string().optional(),
        creditCardId: z.string().optional().describe('Only charges on this card'),
        wallet: z.enum(personIds).optional().describe('Only money sent to, or spent from, this person\'s wallet'),
        paid: z.boolean().optional(),
        addedBy: z.enum(personIds).optional(),
        kind: z.enum(['planned', 'recurring', 'installment', 'quick-spending', 'card-charge', 'card-bill', 'refund']).optional(),
        search: z.string().optional().describe('Text to find in name, comment or category'),
        ...paging,
      },
      annotations: READ,
    },
    async (a) => d.financeEntries(await doc('finance', 'shared'), a)
  );
  tool(
    'finance_debts',
    {
      title: 'Finança: debts',
      description:
        'Every debt (e.g. money owed to a person, in BRL or USD): total, paid, remaining, % paid, every payment, the planned payments from now on, ' +
        'what is not planned yet and the expected payoff month. Also the recurring payments of the Dívidas category (card bills, Terreno…) month by month.',
      annotations: READ,
    },
    async () => fin.financeDebts(await doc('finance', 'shared'), now())
  );
  tool(
    'finance_budget',
    {
      title: 'Finança: plan vs actual by category',
      description:
        'For each month (default: this month) and category: planned, spent, left of the plan, over-plan flag, unpaid planned bills, unplanned (quick) spending, with subcategories. BRL.',
      inputSchema: { ...range, categoryId: z.string().optional() },
      annotations: READ,
    },
    async (a) => fin.financeBudget(await doc('finance', 'shared'), a, now())
  );
  tool(
    'finance_plans',
    {
      title: 'Finança: recurring bills and installment plans',
      description:
        'The plan for a year: every recurring bill/subscription with its amount for each month and what was paid, total recurring per month, installment plans (parcelamentos) with first/last month and what is left, and credit card limits. BRL.',
      inputSchema: { year: z.number().int().min(2000).max(2100).optional().describe('Default: this year') },
      annotations: READ,
    },
    async (a) => fin.financePlans(await doc('finance', 'shared'), a, now())
  );
  tool(
    'finance_caixinhas',
    {
      title: 'Finança: caixinhas',
      description: 'Every caixinha (Nubank pot for a card\'s faturas or planned bills): balance, reserved vs free money, and every guardado / resgate / payment with what it was for.',
      annotations: READ,
    },
    async () => fwr.caixinhasView(await doc('finance', 'shared'), now())
  );
  tool(
    'finance_fuel',
    {
      title: 'Finança: car fuel',
      description:
        'Fill-ups of each vehicle (odometer km, fuel, litres, price per litre, total) newest first, with km/L and cost per km overall and per fuel (gasolina comum vs aditivada, premium, etanol), the current odometer, and the tank: its size, what is probably in it today and how far that goes, and the level before and after each fill-up.',
      inputSchema: { vehicleId: z.string().optional(), limit: z.number().int().min(1).max(500).optional().describe('Fill-ups per vehicle (default 50)') },
      annotations: READ,
    },
    async (a) => fuel.fuelLog(await doc('finance', 'shared'), a, today())
  );
  tool(
    'finance_savings',
    {
      title: 'Finança: savings',
      description: 'Savings (Poupança): savings wallets and goals with progress, and per month and wallet the plan, what was really saved and every movement. BRL.',
      inputSchema: range,
      annotations: READ,
    },
    async (a) => savingsView(await doc('finance', 'shared'), a)
  );

  // Investments
  tool(
    'investment_reference',
    { title: 'Investments: wallets and assets', description: 'Wallets, assets (symbol, class) and staking positions, with ids.', annotations: READ },
    async () => d.investmentReference(await doc('investment', 'shared'))
  );
  tool(
    'investment_transactions',
    {
      title: 'Investments: transactions',
      description: 'Buys, sells, deposits, withdrawals etc. with amount, USD rate and value. Newest first, paginated.',
      inputSchema: {
        ...range,
        assetClass: z.string().optional(),
        walletId: z.string().optional(),
        assetId: z.string().optional(),
        type: z.string().optional().describe('transactionType, e.g. Buy, Sell, Deposit'),
        ...paging,
      },
      annotations: READ,
    },
    async (a) => d.investmentTransactions(await doc('investment', 'shared'), a)
  );
  tool(
    'investment_history',
    {
      title: 'Investments: portfolio value over time',
      description: 'Total portfolio value and value per asset class in USD, from daily snapshots: the last value of each month (default), week or day.',
      inputSchema: { ...range, assetClass: z.string().optional(), every: z.enum(['month', 'week', 'day']).optional() },
      annotations: READ,
    },
    async (a) => d.investmentHistory(await doc('investment', 'shared'), a)
  );
  tool(
    'investment_income',
    { title: 'Investments: income log', description: 'Monthly income in USD (the base of the investment-rate chart).', inputSchema: range, annotations: READ },
    async (a) => d.investmentIncome(await doc('investment', 'shared'), a)
  );

  // Fitness
  const fitnessPerson = z
    .enum(personIds)
    .optional()
    .describe('Same as forPerson (kept for older chats).');
  tool(
    'fitness_log',
    {
      title: 'Fitness: food, workouts, body, supplements',
      description: 'Logged food (with daily calorie/macro totals), workouts, body measurements and supplements in a date range. Ask for a range: the food log is long.',
      inputSchema: { ...range, person: fitnessPerson, kinds: z.array(z.enum(d.FITNESS_KINDS)).optional() },
      annotations: READ,
    },
    async (a) => d.fitnessLog(await doc('fitness', actor(a), actor(a)), a)
  );
  tool(
    'fitness_profile',
    {
      title: 'Fitness: profile and goals',
      description: 'Body profile (height, birth year, activity), calorie and protein targets over time, fitness goals and saved recipes.',
      inputSchema: { person: fitnessPerson },
      annotations: READ,
    },
    async (a) => {
      const p = d.fitnessProfile(await doc('fitness', actor(a), actor(a)));
      return { ...p, recipes: p.recipes.map(recipeView) };
    }
  );

  // Goals (per person: forPerson reads and writes as that person)
  tool(
    'goals_roadmap',
    { title: 'Goals: roadmap', description: 'The person\'s (forPerson) goals, nested sub-goals, tasks (with status) and time logged.', annotations: READ },
    async (a) => d.goalsRoadmap(await doc('goals', actor(a), actor(a)))
  );
  tool(
    'goals_outline',
    {
      title: 'Goals: roadmap outline',
      description:
        'The person\'s (forPerson) roadmap as it reads in the app: paths in order, each goal in its position with derived status and progress %, nested sub-goals and tasks, dependencies, links, time logged, linked habits; then unplaced goals. Start here before changing goals.',
      inputSchema: { goalId: z.string().optional().describe('Only this goal'), includeCompleted: z.boolean().optional().describe('Default true') },
      annotations: READ,
    },
    async (a) => gw.outline(await doc('goals', actor(a), actor(a)), a)
  );
  tool(
    'goals_habits',
    {
      title: 'Goals: habits',
      description: 'The person\'s (forPerson) habits with success/fail counts, and the day-by-day log in the range.',
      inputSchema: range,
      annotations: READ,
    },
    async (a) => d.goalsHabits(await doc('goals', actor(a), actor(a)), a)
  );
  tool(
    'goals_hobbies',
    {
      title: 'Goals: hobbies',
      description: 'The person\'s (forPerson) hobbies: doing now, want to return to, want to try, tried before; what each takes and gives, experience, blockers, week slots, times done, school, real costs and their payments in Finança (paid this month or not), cost per time and to start, and where it stands in the plan; what all of them cost in each of the next 12 months; the room the current ones take against the limits; and what to take up next, ranked.',
      annotations: READ,
    },
    async (a) => {
      const goals = await doc('goals', actor(a), actor(a));
      return hw.hobbiesView(goals, today(), usesFinance(goals['goals-hobbies']?.state?.hobbies) ? await doc('finance', 'shared') : {});
    }
  );

  // Saúde, Events
  tool(
    'saude_overview',
    {
      title: 'Saúde: medicines and medical records',
      description: 'The household medicine cabinet (medicines, packages with expiry, doses taken), people, medical documents/exams and follow-ups.',
      annotations: READ,
    },
    async () => d.saudeView(await backends.saudeState())
  );
  tool(
    'events_list',
    {
      title: 'Events: found and saved',
      description: 'Local events Event Scout found, and the ones saved as interested / going / visited.',
      inputSchema: { ...range, savedOnly: z.boolean().optional(), includeDismissed: z.boolean().optional().describe('Also the ones dismissed') },
      annotations: READ,
    },
    async (a) => {
      const [events, mine] = await Promise.all([a.savedOnly ? null : backends.events(), backends.myEvents()]);
      return d.eventsView(events, mine, a);
    }
  );

  tool(
    'fitness_check_food',
    {
      title: 'Fitness: check food calories',
      description:
        'Finds logged foods whose calories do not add up (against their grams × per-100 g values, or against protein/carbs/fat), for review. Default: the last 30 days of the person (forPerson).',
      inputSchema: { ...range, person: fitnessPerson, tolerancePct: z.number().min(1).max(100).optional().describe('Allowed difference, % (default 15)') },
      annotations: READ,
    },
    async (a) => {
      const from = a.from || new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10);
      return fw.checkFood(await doc('fitness', actor(a), actor(a)), { ...a, from });
    }
  );

  // ── Investments detail, Finança taxes, market data ──
  tool(
    'investment_assets',
    { title: 'Investments: assets in full', description: 'Every asset with its descriptions (EN/UA), links, instrument, sector and hand-kept price.', inputSchema: { assetId: z.string().optional(), assetClass: z.enum(iw.CLASSES).optional() }, annotations: READ },
    async (a) => iw.investmentAssets(await doc('investment', 'shared'), a)
  );
  tool(
    'investment_holdings',
    { title: 'Investments: holdings', description: 'What is held now per asset (and wallet): quantity, average cost, value at the kept price, gain. From the transaction log.', inputSchema: { assetClass: z.enum(iw.CLASSES).optional(), walletId: z.string().optional() }, annotations: READ },
    async (a) => iw.investmentHoldings(await doc('investment', 'shared'), a)
  );
  tool(
    'finance_taxes',
    { title: 'Finança: taxes', description: 'The Impostos page for a year: Simples Nacional DAS per income month (income, guia, paid or forecast, effective rate) and other tax entries.', inputSchema: { year: z.number().int().min(2000).max(2100).optional().describe('Default this year') }, annotations: READ },
    async (a) => fm.financeTaxes(await doc('finance', 'shared'), { year: a.year || Number(today().slice(0, 4)) })
  );
  const PUBLIC = { readOnlyHint: true, openWorldHint: true };
  tool(
    'market_rates',
    { title: 'Market: Brazilian rates', description: 'Live from Banco Central: Selic target and effective, CDI, IPCA (month, 12m), IGP-M, poupança, USD/BRL and EUR/BRL PTAX, plus the Focus survey forecasts (Selic, IPCA, dollar, GDP by year).', inputSchema: { history: z.number().int().min(1).max(24).optional().describe('Also the last N values of each series') }, annotations: PUBLIC },
    async (a) => backends.market.rates(a)
  );
  tool(
    'market_quote',
    { title: 'Market: quotes', description: 'Current price and recent change of stocks, ETFs, FIIs, crypto or currencies (Yahoo Finance). B3 tickers end in .SA, crypto in -USD.', inputSchema: { symbols: z.array(z.string().min(1).max(20)).min(1).max(20), range: z.enum(['5d', '1mo', '3mo', '6mo', '1y', 'ytd', '5y']).optional() }, annotations: PUBLIC },
    async (a) => backends.market.quote(a)
  );
  tool(
    'tax_reference',
    { title: 'Brazilian investment and income tax rules', description: 'A dated summary for a Brazilian tax resident: income tax, Simples Nacional, fixed income table, LCI/LCA, stocks (R$20k), FIIs, crypto (R$35k), investments abroad (Lei 14.754), US withholding and estate tax. Check its sources for changes.', inputSchema: { topic: z.string().optional().describe('incomeTax, fixedIncome, stocksBrazil, fiis, crypto, foreignInvestments, usSpecific, declaration') }, annotations: READ },
    async (a) => taxReference(a)
  );

  const shared = { tool, READ, WRITE, canWrite, backends, people, actor, financeWrite, investmentWrite, fitnessWrite, goalsWrite, goalsWriteAndFiles, readGoals: (a) => doc('goals', actor(a), actor(a)), now, readFinance: () => doc('finance', 'shared'), readInvestments: () => doc('investment', 'shared') };
  registerFinance(shared);
  registerApps(shared);
  registerProjects({ ...shared, person, uploads });

  if (!canWrite) return server;
  const DESTRUCTIVE = { ...WRITE, destructiveHint: true };
  const meal = z.enum(['breakfast', 'lunch', 'dinner', 'snack', 'dessert', 'alcohol', 'other']);
  const foodCategory = z.enum(['vegetable', 'fruit', 'protein', 'carb', 'massa', 'sweet', 'fat', 'other']);
  const exercises = z
    .array(z.object({ name: z.string().min(1).max(200), sets: z.array(z.object({ reps: z.number().int().min(0).max(1000).optional(), weight: z.number().min(0).max(1000).optional().describe('kg'), note: z.string().max(200).optional() })).max(50) }))
    .max(50);
  tool(
    'fitness_update_food',
    {
      title: 'Fitness: edit a logged food',
      description:
        'Changes a food entry of the person (forPerson) (id from fitness_log): name, meal, date, grams, calories, macros, category, note. ' +
        'Changing grams of a catalog food rescales calories and macros; per100g corrects the product\'s per-100 g values and recomputes the entry. null clears an optional field.',
      inputSchema: {
        id: z.string(),
        name: z.string().min(1).max(200).optional(),
        meal: meal.optional(),
        date: z.string().regex(DAY).optional(),
        grams: z.number().min(0).max(10000).nullable().optional(),
        calories: z.number().min(0).max(20000).optional(),
        protein: z.number().min(0).max(1000).nullable().optional(),
        carbs: z.number().min(0).max(2000).nullable().optional(),
        fat: z.number().min(0).max(1000).nullable().optional(),
        category: foodCategory.nullable().optional(),
        note: z.string().max(1000).nullable().optional(),
        per100g: z.object({ calories: z.number().min(0).max(900), protein: z.number().min(0).max(100), carbs: z.number().min(0).max(100), fat: z.number().min(0).max(100) }).optional(),
      },
      annotations: { ...WRITE, idempotentHint: true },
    },
    async (a) => fitnessWrite(a, (data) => fw.updateFood(data, a))
  );
  tool(
    'fitness_delete_food',
    { title: 'Fitness: delete a logged food', description: 'Removes one food entry of the person (forPerson). Confirm with the person first.', inputSchema: { id: z.string() }, annotations: DESTRUCTIVE },
    async (a) => fitnessWrite(a, (data) => fw.deleteFood(data, a))
  );
  tool(
    'fitness_log_workout',
    {
      title: 'Fitness: log a workout',
      description: 'Adds a workout to the person\'s (forPerson) log: type, duration, calories burned, and for the gym the exercises with sets (reps, kg).',
      inputSchema: {
        type: z.enum(fw.ACTIVITY_TYPES),
        name: z.string().max(200).optional().describe('e.g. "Upper body", default the type'),
        durationMin: z.number().min(1).max(1440),
        caloriesBurned: z.number().min(0).max(10000).optional(),
        date: z.string().regex(DAY).optional().describe('YYYY-MM-DD, default today'),
        note: z.string().max(1000).optional(),
        exercises: exercises.optional(),
      },
      annotations: WRITE,
    },
    async (a) => fitnessWrite(a, (data) => fw.logWorkout(data, { ...a, date: a.date || today() }))
  );
  tool(
    'fitness_update_workout',
    {
      title: 'Fitness: edit a workout',
      description: 'Changes a workout of the person (forPerson) (id from fitness_log). exercises replaces the whole list. null clears an optional field.',
      inputSchema: {
        id: z.string(),
        type: z.enum(fw.ACTIVITY_TYPES).optional(),
        name: z.string().min(1).max(200).optional(),
        date: z.string().regex(DAY).optional(),
        durationMin: z.number().min(1).max(1440).optional(),
        caloriesBurned: z.number().min(0).max(10000).nullable().optional(),
        note: z.string().max(1000).nullable().optional(),
        exercises: exercises.nullable().optional(),
      },
      annotations: { ...WRITE, idempotentHint: true },
    },
    async (a) => fitnessWrite(a, (data) => fw.updateWorkout(data, a))
  );
  tool(
    'fitness_delete_workout',
    { title: 'Fitness: delete a workout', description: 'Removes one workout of the person (forPerson). Confirm with the person first.', inputSchema: { id: z.string() }, annotations: DESTRUCTIVE },
    async (a) => fitnessWrite(a, (data) => fw.deleteWorkout(data, a))
  );

  tool(
    'finance_add_spending',
    {
      title: 'Finança: log a spending',
      description:
        'Adds a paid spending ("Registrar gasto") to the shared budget, marked as added by the person (forPerson). ' +
        'Use category ids from finance_reference. A credit card purchase: paidWith card, creditCardId and installments (its faturas follow). Money spent from a person\'s wallet: paidWith wallet. ' +
        'Not for planned bills (finance_pay_entry), money sent to a wallet (finance_send_to_wallet) or back from it (finance_return_from_wallet), a spend on a card in another currency (finance_add_foreign_card_movement), nor filling up the car (finance_log_fuel).',
      inputSchema: {
        name: z.string().min(1).max(200),
        amountBRL: z.number().positive().max(10_000_000),
        categoryId: z.string(),
        subcategoryId: z.string().optional(),
        date: z.string().regex(DAY).optional().describe('YYYY-MM-DD, default today'),
        time: z.string().regex(TIME).optional().describe('HH:MM (24h) it was spent. Default: now, when the date is today'),
        comment: z.string().max(1000).optional(),
        ...paySource(people),
      },
      annotations: WRITE,
    },
    async (a) =>
      financeWrite((data) => {
        const date = a.date || today();
        const r = fwr.addSpending(data, { ...a, date }, actor(a), ctx());
        return { ...r, categoryPlan: planAfterSpending(data, { ...a, date, firstFatura: r.firstFatura }, now()) };
      })
  );
  tool(
    'fitness_log_food',
    {
      title: 'Fitness: log food',
      description: 'Adds a food entry to the person\'s (forPerson) food log.',
      inputSchema: {
        name: z.string().min(1).max(200),
        meal: z.enum(['breakfast', 'lunch', 'dinner', 'snack', 'dessert', 'alcohol', 'other']),
        calories: z.number().min(0).max(20000),
        protein: z.number().min(0).optional(),
        carbs: z.number().min(0).optional(),
        fat: z.number().min(0).optional(),
        grams: z.number().min(0).optional(),
        category: z.enum(['vegetable', 'fruit', 'protein', 'carb', 'massa', 'sweet', 'fat', 'other']).optional(),
        date: z.string().regex(DAY).optional().describe('YYYY-MM-DD, default today'),
        note: z.string().max(1000).optional(),
      },
      annotations: WRITE,
    },
    async (a) => backends.updateDoc(actor(a), 'fitness', actor(a), (data) => d.logFood(data, { ...a, date: a.date || today() }))
  );
  tool(
    'fitness_log_body',
    {
      title: 'Fitness: log body measurements',
      description: 'Records a day\'s measurements: weight (kg), body fat (%), chest, waist, hips, right thigh, right arm (cm), body density, skinfolds (mm per site), note. A second call the same day fills in that day\'s entry.',
      inputSchema: {
        weight: z.number().min(20).max(400).optional(),
        bodyFat: z.number().min(1).max(75).optional(),
        chest: z.number().min(30).max(250).optional(),
        waist: z.number().min(30).max(250).optional(),
        hips: z.number().min(30).max(250).optional(),
        thigh: z.number().min(10).max(150).optional(),
        arm: z.number().min(10).max(100).optional(),
        bodyDensity: z.number().min(0.9).max(1.2).optional().describe('g/cm³, from a skinfold protocol'),
        skinfolds: z.object(Object.fromEntries(fp.SKINFOLD_SITES.map((k) => [k, z.number().min(1).max(100).optional()]))).optional(),
        date: z.string().regex(DAY).optional().describe('YYYY-MM-DD, default today'),
        note: z.string().max(1000).optional(),
      },
      annotations: { ...WRITE, idempotentHint: true },
    },
    async (a) => fitnessWrite(a, (data) => fp.logMeasurements(data, { ...a, forPerson: undefined, person: undefined, date: a.date || today() }))
  );
  tool(
    'fitness_update_body',
    {
      title: 'Fitness: correct a body entry',
      description: 'Changes measurements of one body entry (id from fitness_log, kind body). null clears a value; skinfolds merge by site (null clears them all).',
      inputSchema: {
        id: z.string(),
        date: z.string().regex(DAY).optional(),
        ...Object.fromEntries(fp.BODY_FIELDS.map((k) => [k, z.number().positive().nullable().optional()])),
        skinfolds: z.object(Object.fromEntries(fp.SKINFOLD_SITES.map((k) => [k, z.number().min(1).max(100).optional()]))).nullable().optional(),
        note: z.string().max(1000).nullable().optional(),
      },
      annotations: { ...WRITE, idempotentHint: true },
    },
    async ({ forPerson, person: _p, ...a }) => fitnessWrite({ forPerson }, (data) => fp.updateMeasurement(data, a))
  );
  tool(
    'fitness_delete_body',
    { title: 'Fitness: delete a body entry', description: 'Removes one day\'s measurements. Confirm first.', inputSchema: { id: z.string() }, annotations: DESTRUCTIVE },
    async (a) => fitnessWrite(a, (data) => fp.deleteMeasurement(data, a))
  );
  tool(
    'fitness_set_targets',
    {
      title: 'Fitness: set daily calorie / protein target',
      description: 'The daily calorie and/or protein target the app judges each day against, from a date on (default today). Earlier days keep theirs.',
      inputSchema: { calories: z.number().int().min(800).max(8000).optional(), protein: z.number().min(10).max(500).optional(), from: z.string().regex(DAY).optional() },
      annotations: { ...WRITE, idempotentHint: true },
    },
    async (a) => fitnessWrite(a, (data) => fp.setTargets(data, { calories: a.calories, protein: a.protein, from: a.from || today() }))
  );
  tool(
    'fitness_set_plan',
    {
      title: 'Fitness: set the diet / training plan',
      description:
        'Writes the plan shown at the top of Fitness → Goals: the advice as text (meals, timing, training, what to watch; plain text with line breaks and "- " lists), ' +
        'and sets its numbers in the app: calories and protein as the daily target from `from` (default today), carbs and fat (g) as daily goals. Replaces the previous plan. Agree it with the person first.',
      inputSchema: {
        text: z.string().min(1).max(20000),
        calories: z.number().int().min(800).max(8000).optional(),
        protein: z.number().min(10).max(500).optional(),
        carbs: z.number().min(0).max(1500).optional(),
        fat: z.number().min(0).max(500).optional(),
        from: z.string().regex(DAY).optional(),
      },
      annotations: WRITE,
    },
    async (a) => fitnessWrite(a, (data) => fp.setPlan(data, { text: a.text, calories: a.calories, protein: a.protein, carbs: a.carbs, fat: a.fat, from: a.from || today(), by: 'chatgpt' }))
  );
  tool(
    'fitness_clear_plan',
    { title: 'Fitness: remove the plan text', description: 'Removes the plan text from Goals; targets and goals stay. Confirm first.', annotations: DESTRUCTIVE },
    async (a) => fitnessWrite(a, (data) => fp.clearPlan(data))
  );
  tool(
    'fitness_set_profile',
    {
      title: 'Fitness: edit the body profile',
      description: 'Height (cm), birth year, gender, activity level and body goal: what the app uses for calorie estimates. null clears.',
      inputSchema: {
        height: z.number().min(100).max(250).optional(),
        birthYear: z.number().int().min(1920).max(2020).nullable().optional(),
        gender: z.enum(['male', 'female']).nullable().optional(),
        activityLevel: z.enum(['sedentary', 'light', 'moderate', 'active', 'very_active']).nullable().optional(),
        bodyGoal: z.enum(['muscle', 'lose_weight', 'maintain', 'other']).nullable().optional(),
      },
      annotations: { ...WRITE, idempotentHint: true },
    },
    async ({ forPerson, person: _p, ...a }) => fitnessWrite({ forPerson }, (data) => fp.setProfile(data, a))
  );
  const goalDirection = z.enum(['reach', 'min', 'max']);
  tool(
    'fitness_add_goal',
    {
      title: 'Fitness: add a goal',
      description:
        'A goal on the Goals page. daily_* reset each day, weekly_* each week; weight_target / body_fat / waist_target converge from the value at startDate (or baseline). ' +
        'direction: min = at least, max = at most, reach = get to it; default as the app chooses.',
      inputSchema: { type: z.enum(fp.GOAL_TYPES), target: z.number().positive(), direction: goalDirection.optional(), startDate: z.string().regex(DAY).optional(), baseline: z.number().positive().optional(), note: z.string().max(1000).optional() },
      annotations: WRITE,
    },
    async (a) => fitnessWrite(a, (data) => fp.addGoal(data, { type: a.type, target: a.target, direction: a.direction, startDate: a.startDate || today(), baseline: a.baseline, note: a.note }))
  );
  tool(
    'fitness_update_goal',
    { title: 'Fitness: edit a goal', description: 'Changes a goal\'s target, direction, start date, baseline or note (goal id from fitness_profile). null clears.', inputSchema: { goalId: z.string(), target: z.number().positive().optional(), direction: goalDirection.optional(), startDate: z.string().regex(DAY).optional(), baseline: z.number().positive().nullable().optional(), note: z.string().max(1000).nullable().optional() }, annotations: { ...WRITE, idempotentHint: true } },
    async ({ forPerson, person: _p, ...a }) => fitnessWrite({ forPerson }, (data) => fp.updateGoal(data, a))
  );
  tool(
    'fitness_delete_goal',
    { title: 'Fitness: delete a goal', description: 'Removes a goal from the Goals page. Confirm first.', inputSchema: { goalId: z.string() }, annotations: DESTRUCTIVE },
    async (a) => fitnessWrite(a, (data) => fp.deleteGoal(data, a))
  );
  tool(
    'goals_set_habit',
    {
      title: 'Goals: mark a habit',
      description: 'Marks a habit as success or fail for a day, or clears the mark. Habit ids come from goals_habits.',
      inputSchema: {
        habitId: z.string(),
        status: z.enum(['success', 'fail', 'clear']),
        date: z.string().regex(DAY).optional().describe('YYYY-MM-DD, default today'),
      },
      annotations: { ...WRITE, idempotentHint: true },
    },
    async (a) => backends.updateDoc(actor(a), 'goals', actor(a), (data) => d.setHabit(data, { ...a, date: a.date || today() }))
  );
  tool(
    'goals_set_task_status',
    {
      title: 'Goals: set a task\'s status',
      description: 'Sets a roadmap task to not-started, in-progress or completed. Task ids come from goals_roadmap.',
      inputSchema: { taskId: z.string(), status: z.enum(['not-started', 'in-progress', 'completed']) },
      annotations: { ...WRITE, idempotentHint: true },
    },
    async (a) => backends.updateDoc(actor(a), 'goals', actor(a), (data) => d.setTaskStatus(data, a))
  );

  // Goals roadmap management
  const status = z.enum(gw.STATUSES);
  const importance = z.enum(gw.IMPORTANCE);
  const day = z.string().regex(DAY);
  const tags = z.array(z.string().min(1).max(50)).max(20);
  const icon = z.string().max(16).describe('An emoji');
  const color = z.string().regex(/^#[0-9a-fA-F]{6}$/).describe('#rrggbb');
  const description = z.string().max(20000).describe('Plain text or markdown: notes, plan, materials, links');
  const measure = z.object({ done: z.number().min(0), total: z.number().positive(), unit: z.string().max(30).optional() }).describe('Hand-kept counter, e.g. 150/300 pages; counts only while the sub-goal has no tasks or sub-goals');
  const clearNote = ' null clears an optional field.';
  const goalFields = {
    description: description.optional(),
    importance: importance.optional(),
    tags: tags.optional(),
    targetDate: day.optional().describe('YYYY-MM-DD, informational'),
    icon: icon.optional(),
    color: color.optional(),
  };
  const nullable = (shape) => Object.fromEntries(Object.entries(shape).map(([k, v]) => [k, v.unwrap().nullable().optional()]));

  tool(
    'goals_create_path',
    { title: 'Goals: create a path', description: 'Adds a named roadmap path ("Work", "Sport"…) as the last tab.', inputSchema: { name: z.string().min(1).max(100), icon: icon.optional() }, annotations: WRITE },
    async (a) => goalsWrite(a, (data) => gw.createPath(data, a))
  );
  tool(
    'goals_update_path',
    { title: 'Goals: rename or reorder a path', description: 'Renames a path, changes its emoji, or moves its tab (position 1 = first).' + clearNote, inputSchema: { id: z.string(), name: z.string().min(1).max(100).optional(), icon: icon.nullable().optional(), position: z.number().int().min(1).optional() }, annotations: { ...WRITE, idempotentHint: true } },
    async (a) => goalsWrite(a, (data) => gw.updatePath(data, a))
  );
  tool(
    'goals_delete_path',
    { title: 'Goals: delete a path', description: 'Removes a path; its goals are kept and become unplaced. Confirm with the person first.', inputSchema: { id: z.string() }, annotations: { ...WRITE, destructiveHint: true } },
    async (a) => goalsWrite(a, (data) => gw.deletePath(data, a))
  );
  tool(
    'goals_create_goal',
    {
      title: 'Goals: create a goal',
      description: 'Adds a goal. With pathId it goes on that path (last, or at position); without, it is unplaced. dependsOn = ids of goals (any path) it waits on.',
      inputSchema: { title: z.string().min(1).max(200), ...goalFields, pathId: z.string().optional(), position: z.number().int().min(1).optional(), dependsOn: z.array(z.string()).max(50).optional() },
      annotations: WRITE,
    },
    async (a) => goalsWrite(a, (data) => gw.createGoal(data, a))
  );
  tool(
    'goals_create_plan',
    {
      title: 'Goals: create a goal with its whole plan',
      description:
        'Creates a goal with nested sub-goals and their tasks in one change. Inside the plan, a sub-goal\'s dependsOn names sibling sub-goals by their key (or title). Prefer this for a new goal with structure.',
      inputSchema: {
        title: z.string().min(1).max(200),
        ...goalFields,
        pathId: z.string().optional(),
        position: z.number().int().min(1).optional(),
        dependsOn: z.array(z.string()).max(50).optional().describe('Existing goal ids'),
        subGoals: z.array(z.any()).max(200).optional().describe(
          'Each: {key?, title, description?, importance?, tags?, targetDate?, measure?, icon?, color?, dependsOn?: [sibling key or title], tasks?: [{title, dueDate?, note?, status?}], subGoals?: [same shape, nested]}'
        ),
      },
      annotations: WRITE,
    },
    async (a) => goalsWrite(a, (data) => gw.createPlan(data, a))
  );
  tool(
    'goals_update_goal',
    {
      title: 'Goals: edit a goal',
      description:
        'Changes a goal: title, description, importance, tags, target date, icon, color, dependsOn (replaces the list), statusOverride (mark complete / reopen; null = derive from its tasks), ' +
        'pathId (move to another path; null = unplace), position on its path (1 = first).' + clearNote,
      inputSchema: {
        id: z.string(),
        title: z.string().min(1).max(200).optional(),
        ...nullable(goalFields),
        dependsOn: z.array(z.string()).max(50).nullable().optional(),
        statusOverride: status.nullable().optional(),
        pathId: z.string().nullable().optional(),
        position: z.number().int().min(1).optional(),
      },
      annotations: { ...WRITE, idempotentHint: true },
    },
    async (a) => goalsWrite(a, (data) => gw.updateGoal(data, a))
  );
  tool(
    'goals_delete_goal',
    { title: 'Goals: delete a goal', description: 'Deletes a goal with all its sub-goals, tasks and logged time. Confirm with the person first.', inputSchema: { id: z.string() }, annotations: { ...WRITE, destructiveHint: true } },
    async (a) => goalsWriteAndFiles(a, (data) => gw.deleteGoal(data, a))
  );
  tool(
    'goals_add_link',
    { title: 'Goals: attach a link', description: 'Attaches a link (article, course, video, doc) to a goal\'s materials.', inputSchema: { goalId: z.string(), url: z.string().url(), name: z.string().max(200).optional() }, annotations: WRITE },
    async (a) => goalsWrite(a, (data) => gw.addLink(data, a))
  );
  tool(
    'goals_remove_link',
    { title: 'Goals: remove a link or file', description: 'Removes a link or an attached file from a goal\'s materials (attachments of goals_outline). Confirm first.', inputSchema: { goalId: z.string(), attachmentId: z.string() }, annotations: { ...WRITE, destructiveHint: true } },
    async (a) => goalsWriteAndFiles(a, (data) => gw.removeAttachment(data, a))
  );
  const subFields = { ...goalFields, measure: measure.optional() };
  tool(
    'goals_create_subgoal',
    {
      title: 'Goals: create a sub-goal',
      description: 'Adds a sub-goal: at the top of a goal (goalId) or nested under another sub-goal (parentId). dependsOn = ids of sibling sub-goals (same parent) it waits on.',
      inputSchema: { title: z.string().min(1).max(200), goalId: z.string().optional(), parentId: z.string().optional(), ...subFields, dependsOn: z.array(z.string()).max(50).optional() },
      annotations: WRITE,
    },
    async (a) => goalsWrite(a, (data) => gw.createSubGoal(data, a))
  );
  tool(
    'goals_update_subgoal',
    {
      title: 'Goals: edit or move a sub-goal',
      description:
        'Changes a sub-goal (title, description, importance, tags, target date, measure, icon, color, dependsOn, statusOverride), reorders it among siblings (position, 1 = first), ' +
        'or moves it with its whole subtree: parentId = under another sub-goal, goalId alone = top level of that goal.' + clearNote,
      inputSchema: {
        id: z.string(),
        title: z.string().min(1).max(200).optional(),
        ...nullable(subFields),
        dependsOn: z.array(z.string()).max(50).nullable().optional(),
        statusOverride: status.nullable().optional(),
        goalId: z.string().optional(),
        parentId: z.string().optional(),
        position: z.number().int().min(1).optional(),
      },
      annotations: { ...WRITE, idempotentHint: true },
    },
    async (a) => goalsWrite(a, (data) => gw.updateSubGoal(data, a))
  );
  tool(
    'goals_delete_subgoal',
    { title: 'Goals: delete a sub-goal', description: 'Deletes a sub-goal with everything nested under it (sub-goals, tasks, time). Confirm with the person first.', inputSchema: { id: z.string() }, annotations: { ...WRITE, destructiveHint: true } },
    async (a) => goalsWrite(a, (data) => gw.deleteSubGoal(data, a))
  );
  tool(
    'goals_create_task',
    { title: 'Goals: create a task', description: 'Adds a task to a sub-goal (tasks never hang off a goal directly).', inputSchema: { subGoalId: z.string(), title: z.string().min(1).max(300), dueDate: day.optional(), note: z.string().max(5000).optional(), status: status.optional() }, annotations: WRITE },
    async (a) => goalsWrite(a, (data) => gw.createTask(data, a))
  );
  tool(
    'goals_update_task',
    { title: 'Goals: edit a task', description: 'Changes a task\'s title, status, due date or note, or moves it to another sub-goal.' + clearNote, inputSchema: { id: z.string(), title: z.string().min(1).max(300).optional(), status: status.optional(), dueDate: day.nullable().optional(), note: z.string().max(5000).nullable().optional(), subGoalId: z.string().optional() }, annotations: { ...WRITE, idempotentHint: true } },
    async (a) => goalsWrite(a, (data) => gw.updateTask(data, a))
  );
  tool(
    'goals_delete_task',
    { title: 'Goals: delete a task', description: 'Deletes a task and the time logged on it. Confirm with the person first.', inputSchema: { id: z.string() }, annotations: { ...WRITE, destructiveHint: true } },
    async (a) => goalsWrite(a, (data) => gw.deleteTask(data, a))
  );
  tool(
    'goals_log_time',
    { title: 'Goals: log time', description: 'Records minutes spent on a task or sub-goal on a day.', inputSchema: { targetId: z.string(), minutes: z.number().min(1).max(1440), date: day.optional().describe('Default today'), note: z.string().max(1000).optional() }, annotations: WRITE },
    async (a) => goalsWrite(a, (data) => gw.logTime(data, { ...a, date: a.date || today() }))
  );
  tool(
    'goals_link_habit',
    { title: 'Goals: link a habit to a goal', description: 'Links a habit (id from goals_habits) to a goal, or unlinks it when goalId is null.', inputSchema: { habitId: z.string(), goalId: z.string().nullable() }, annotations: { ...WRITE, idempotentHint: true } },
    async (a) => goalsWrite(a, (data) => gw.linkHabit(data, a))
  );

  // Finança management (shared document)
  const brl = z.number().positive().max(10_000_000);
  const ymd = z.string().regex(DAY);
  const ym = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);
  tool(
    'finance_add_planned',
    {
      title: 'Finança: plan a bill',
      description: 'Adds an unpaid planned entry (a bill or expected expense) to a month of the shared budget, marked as added by the person (forPerson).',
      inputSchema: { name: z.string().min(1).max(200), amountBRL: brl, month: ym.describe('YYYY-MM'), categoryId: z.string(), subcategoryId: z.string().optional(), dueDay: z.number().int().min(1).max(31).optional(), comment: z.string().max(1000).optional() },
      annotations: WRITE,
    },
    async (a) => financeWrite((data) => ({ ...fwr.addPlanned(data, a, actor(a)), categoryPlan: planAfter(data, a, now()) }))
  );
  tool(
    'finance_pay_entry',
    {
      title: 'Finança: pay a planned bill',
      description:
        'Records a payment toward a planned entry (default: what is left of it). Partial payments add up; it closes when the total reaches the plan, or with complete. ' +
        'fromCaixinhas: how much of it came out of which caixinha. paidWith card / wallet: the whole bill was paid on a credit card (in installments) or from a person\'s wallet. ' +
        'extraToNextFaturas: a card fatura paid above its amount, the extra comes off the card\'s next faturas (adiantado). A USD bill (e.g. Loan) also needs nativeAmount, the dollars sent. A bill connected to a card in another currency is charged to that card by default; paidWith account pays it from the account.',
      inputSchema: {
        entryId: z.string(),
        amountBRL: brl.optional(),
        date: ymd.optional().describe('When the money left, default today'),
        complete: z.boolean().optional().describe('Close it even if the total is below the plan'),
        nativeAmount: z.number().positive().optional(),
        foreignCardId: z.string().optional().describe('Paid with this card in another currency (finance_foreign_cards): the whole bill, adds to its debt. nativeAmount in its currency; not needed when the bill is already connected to it'),
        fromCaixinhas: z.array(z.object({ caixinhaId: z.string(), amountBRL: brl })).max(10).optional(),
        extraToNextFaturas: z.boolean().optional(),
        ...paySource(people),
      },
      annotations: WRITE,
    },
    async (a) => {
      // Only a bill charged to a card in another currency without its reais needs the rate.
      const rates = a.amountBRL === undefined ? await backends.market.currencyRates(['UAH', 'USD', 'EUR', 'GBP']) : null;
      return financeWrite((data) => fwr.payEntry(data, { ...a, date: a.date || today() }, { ...ctx(), rates }));
    }
  );
  tool(
    'finance_unpay_entry',
    { title: 'Finança: undo a payment', description: 'Puts a paid entry back to unpaid: money a caixinha paid returns to it, a card purchase and its parcelas are undone, an adiantado goes back on the next faturas. Confirm first.', inputSchema: { entryId: z.string() }, annotations: { ...WRITE, destructiveHint: true } },
    async (a) => financeWrite((data) => fwr.unpayEntry(data, a, ctx()))
  );
  tool(
    'finance_refund_entry',
    {
      title: 'Finança: estorno (refund)',
      description:
        'Money back from a cancelled purchase (estornar), all of it or part, on the day it came back. entryId is the purchase; with the id of an estorno, corrects that one. The purchase stays as it was. ' +
        'It returns the way it was paid: account, wallet, or credit on the card, where parcelas still to come are cancelled first. For a purchase logged by mistake delete the entry instead.',
      inputSchema: {
        entryId: z.string(),
        amountBRL: brl.optional().describe('Default: everything not refunded yet'),
        date: ymd.optional().describe('The day the money came back (default today)'),
        comment: z.string().max(500).nullable().optional(),
      },
      annotations: WRITE,
    },
    async (a) => financeWrite((data) => fwr.refundEntry(data, a, ctx()))
  );
  tool(
    'finance_update_entry',
    {
      title: 'Finança: edit an entry',
      description: 'Changes an entry\'s name, amount, category/subcategory, month, due day, comment, paid date and time or who added it. For a one-off spending also how it was paid (paidWith, creditCardId, installments, walletPerson); its parcelas and faturas follow. null clears subcategoryId, dueDay or comment.',
      inputSchema: {
        entryId: z.string(),
        name: z.string().min(1).max(200).optional(),
        amountBRL: brl.optional(),
        categoryId: z.string().optional(),
        subcategoryId: z.string().nullable().optional(),
        month: ym.optional(),
        dueDay: z.number().int().min(1).max(31).nullable().optional(),
        comment: z.string().max(1000).nullable().optional(),
        paidDate: ymd.optional(),
        paidTime: z.string().regex(TIME).nullable().optional().describe('HH:MM (24h) of paidDate; null = unknown'),
        addedBy: z.enum(personIds).optional(),
        ...paySource(people),
      },
      annotations: { ...WRITE, idempotentHint: true },
    },
    async (a) => financeWrite((data) => fwr.updateEntry(data, a, ctx()))
  );
  tool(
    'finance_delete_entry',
    { title: 'Finança: delete an entry', description: 'Deletes a budget entry (a recurring bill\'s month is skipped so it is not recreated; a card purchase goes with its parcelas). Confirm with the person first.', inputSchema: { entryId: z.string() }, annotations: { ...WRITE, destructiveHint: true } },
    async (a) => financeWrite((data) => fwr.deleteEntry(data, a, ctx()))
  );
  const fuelKind = z.enum(fuel.FUEL_KINDS).describe('comum = gasolina comum, aditivada = gasolina aditivada, premium = Podium etc., etanol = álcool');
  const km = z.number().int().min(1).max(2_000_000);
  const litres = z.number().positive().max(500);
  tool(
    'finance_log_fuel',
    {
      title: 'Finança: log a fill-up',
      description:
        'Logs filling up the car: odometer km, fuel, litres and price (two of liters, totalBRL, pricePerLiterBRL). Also adds the spending to the shared budget, so do not call finance_add_spending too. ' +
        'Ask which gasoline (comum or aditivada) and whether the tank was filled up if not said: km/L is measured between full tanks. ' +
        'previousTank in the answer is how far the previous tank went (km/L), now measured; the new fill-up has no km/L until the next one.',
      inputSchema: {
        odometerKm: km.describe('What the odometer shows now, e.g. 69600'),
        fuel: fuelKind,
        fullTank: z.boolean().describe('Whether the tank was filled to the top'),
        liters: litres.optional(),
        totalBRL: brl.optional().describe('Total paid'),
        pricePerLiterBRL: z.number().positive().max(100).optional().describe('e.g. 6.299'),
        date: ymd.optional().describe('YYYY-MM-DD, default today'),
        vehicleId: z.string().optional().describe('Default: the only vehicle in use'),
        note: z.string().max(500).optional().describe('e.g. the station'),
        budgetEntryId: z.string().optional().describe('When the spending is already in the budget: completes that entry instead of adding another'),
        addToBudget: z.boolean().optional().describe('Default true; false keeps it only in Garagem (e.g. paid on a credit card and logged in the app)'),
      },
      annotations: WRITE,
    },
    async (a) => financeWrite((data) => fuel.logFuel(data, { ...a, date: a.date || today() }, actor(a)))
  );
  tool(
    'finance_update_fuel',
    {
      title: 'Finança: edit a fill-up',
      description: 'Corrects or completes a fill-up (id from finance_fuel). Its budget spending follows. For ids starting with "budget:" only km, fuel, litres and full tank; date and amount go through finance_update_entry.',
      inputSchema: {
        id: z.string(),
        odometerKm: km.optional(),
        fuel: fuelKind.optional(),
        fullTank: z.boolean().optional(),
        liters: litres.optional(),
        totalBRL: brl.optional(),
        date: ymd.optional(),
        note: z.string().max(500).nullable().optional(),
      },
      annotations: { ...WRITE, idempotentHint: true },
    },
    async (a) => financeWrite((data) => fuel.updateFuel(data, a, 'updated', ctx()))
  );
  tool(
    'finance_delete_fuel',
    {
      title: 'Finança: delete a fill-up',
      description: 'Deletes a fill-up and the budget spending created with it (deleteBudgetEntry false keeps the spending). Confirm with the person first.',
      inputSchema: { id: z.string(), deleteBudgetEntry: z.boolean().optional() },
      annotations: { ...WRITE, destructiveHint: true },
    },
    async (a) => financeWrite((data) => fuel.deleteFuel(data, a, ctx()))
  );
  tool(
    'finance_caixinha_guardar',
    {
      title: 'Finança: put money in a caixinha',
      description:
        'Guardar: adds money to a caixinha, optionally reserved for one purpose: forEntryIds (unpaid planned bills), faturaYm (a card bill month), purchaseEntryId (a card purchase) or installmentPlanId. Without one it is livre.',
      inputSchema: {
        caixinhaId: z.string(),
        amountBRL: brl,
        date: ymd.optional(),
        note: z.string().max(500).optional(),
        forEntryIds: z.array(z.string()).max(20).optional(),
        faturaYm: ym.optional(),
        purchaseEntryId: z.string().optional(),
        installmentPlanId: z.string().optional(),
      },
      annotations: WRITE,
    },
    async (a) => financeWrite((data) => fwr.guardar(data, { ...a, date: a.date || today() }))
  );
  tool(
    'finance_caixinha_resgatar',
    { title: 'Finança: take money out of a caixinha', description: 'Resgatar: moves money from a caixinha back to the account. fromDepositId = the guardado it comes out of (releases that reservation); without it only what is livre can be taken.', inputSchema: { caixinhaId: z.string(), amountBRL: brl, date: ymd.optional(), note: z.string().max(500).optional(), fromDepositId: z.string().optional() }, annotations: WRITE },
    async (a) => financeWrite((data) => fwr.resgatar(data, { ...a, date: a.date || today() }, ctx()))
  );
  tool(
    'finance_caixinha_transfer',
    { title: 'Finança: move money between caixinhas', description: 'Moves money from one caixinha to another.', inputSchema: { fromCaixinhaId: z.string(), toCaixinhaId: z.string(), amountBRL: brl, date: ymd.optional() }, annotations: WRITE },
    async (a) => financeWrite((data) => fwr.transfer(data, { ...a, date: a.date || today() }))
  );
  tool(
    'finance_caixinha_update_movement',
    {
      title: 'Finança: edit a caixinha movement',
      description: 'Changes the amount, date or note of a caixinha movement, or what a guardado is set aside for (reserveFor takes one purpose, null makes it livre). Both halves of a transfer change together.',
      inputSchema: {
        caixinhaId: z.string(),
        movementId: z.string(),
        amountBRL: brl.optional(),
        date: ymd.optional(),
        note: z.string().max(500).nullable().optional(),
        reserveFor: z.object({ forEntryIds: z.array(z.string()).max(20).optional(), faturaYm: ym.optional(), purchaseEntryId: z.string().optional(), installmentPlanId: z.string().optional() }).nullable().optional(),
      },
      annotations: { ...WRITE, idempotentHint: true },
    },
    async (a) => financeWrite((data) => fwr.updateMovement(data, a, ctx()))
  );
  tool(
    'finance_caixinha_delete_movement',
    { title: 'Finança: delete a caixinha movement', description: 'Deletes a guardado, resgate or payment from a caixinha (a transfer goes with its other half). Confirm first.', inputSchema: { caixinhaId: z.string(), movementId: z.string() }, annotations: { ...WRITE, destructiveHint: true } },
    async (a) => financeWrite((data) => fwr.deleteMovement(data, a))
  );

  // Saúde management, through Saúde's own API
  const sd = (method, path, body) => backends.saude(method, path, body);
  const enc = encodeURIComponent;
  const expiry = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])(-\d{2})?$/).describe('YYYY-MM or YYYY-MM-DD');
  const pkg = { expiresOn: expiry, quantity: z.number().min(0).optional().describe('Units left in the box'), openedAt: ymd.optional(), location: z.string().max(100).optional(), note: z.string().max(1000).optional() };
  tool(
    'saude_add_medicine',
    {
      title: 'Saúde: add a medicine',
      description:
        'Adds a medicine to the cabinet, with its first box. Never asks Saúde\'s AI to look it up. To fill in its info (ingredients, dosing, warnings), call saude_update_medicine with info in the same shape as an existing medicine in saude_overview.',
      inputSchema: { name: z.string().min(1).max(200), form: z.string().max(50).optional(), package: z.object(pkg).optional(), note: z.string().max(1000).optional() },
      annotations: WRITE,
    },
    async (a) => {
      const r = await sd('POST', '/api/medicines', { name: a.name, form: a.form, package: a.package, classify: false });
      if (a.note) await sd('PATCH', `/api/medicines/${enc(r.medicine.id)}`, { note: a.note });
      return r;
    }
  );
  tool(
    'saude_update_medicine',
    {
      title: 'Saúde: edit a medicine',
      description: 'Changes a medicine\'s name, form, note, archived flag, or its info (whole MedicineInfo object, same shape as in saude_overview; trilingual pt/uk/en texts). verified: confirm the info as checked.',
      inputSchema: { id: z.string(), name: z.string().min(1).max(200).optional(), form: z.string().max(50).optional(), note: z.string().max(1000).optional(), archived: z.boolean().optional(), info: z.record(z.string(), z.any()).optional(), verified: z.boolean().optional() },
      annotations: { ...WRITE, idempotentHint: true },
    },
    async ({ id, verified, ...rest }) => sd('PATCH', `/api/medicines/${enc(id)}`, { ...rest, ...(verified ? { status: 'verified' } : {}) })
  );
  tool(
    'saude_delete_medicine',
    { title: 'Saúde: delete a medicine', description: 'Deletes a medicine and its boxes. Prefer archived for one that ran out. Confirm first.', inputSchema: { id: z.string() }, annotations: { ...WRITE, destructiveHint: true } },
    async (a) => sd('DELETE', `/api/medicines/${enc(a.id)}`)
  );
  tool(
    'saude_add_package',
    { title: 'Saúde: add a box', description: 'Adds a box (package) of a medicine, with its expiry and optional quantity and place.', inputSchema: { medicineId: z.string(), ...pkg }, annotations: WRITE },
    async (a) => sd('POST', '/api/packages', a)
  );
  tool(
    'saude_update_package',
    { title: 'Saúde: edit a box', description: 'Changes a box\'s expiry, quantity, opened date, place or note; archived = used up or thrown away. null clears quantity or openedAt.', inputSchema: { id: z.string(), expiresOn: expiry.optional(), quantity: z.number().min(0).nullable().optional(), openedAt: ymd.nullable().optional(), location: z.string().max(100).optional(), note: z.string().max(1000).optional(), archived: z.boolean().optional() }, annotations: { ...WRITE, idempotentHint: true } },
    async ({ id, ...rest }) => sd('PATCH', `/api/packages/${enc(id)}`, rest)
  );
  tool(
    'saude_delete_package',
    { title: 'Saúde: delete a box', description: 'Deletes a box entered by mistake (use archived for one used up). Confirm first.', inputSchema: { id: z.string() }, annotations: { ...WRITE, destructiveHint: true } },
    async (a) => sd('DELETE', `/api/packages/${enc(a.id)}`)
  );
  tool(
    'saude_log_dose',
    {
      title: 'Saúde: log a dose',
      description: 'Records a dose taken by a household person (person ids from saude_overview people). packageId: the box used, whose quantity goes down.',
      inputSchema: { personId: z.string(), medicineId: z.string(), units: z.number().positive().max(100), takenAt: z.string().optional().describe('ISO date-time, default now'), packageId: z.string().optional(), symptomId: z.string().optional(), note: z.string().max(1000).optional() },
      annotations: WRITE,
    },
    async (a) => sd('POST', '/api/doses', a)
  );
  tool(
    'saude_delete_dose',
    { title: 'Saúde: delete a dose', description: 'Removes a dose logged by mistake.', inputSchema: { id: z.string() }, annotations: { ...WRITE, destructiveHint: true } },
    async (a) => sd('DELETE', `/api/doses/${enc(a.id)}`)
  );
  tool(
    'saude_update_document',
    {
      title: 'Saúde: edit a medical document',
      description: 'Changes a document\'s (exam, prescription, report) title, type, date, provider, doctor, tags, note or follow-up date. null clears a field.',
      inputSchema: {
        id: z.string(),
        title: z.string().max(200).nullable().optional(),
        type: z.string().max(50).nullable().optional(),
        date: ymd.nullable().optional(),
        provider: z.string().max(200).nullable().optional(),
        doctor: z.string().max(200).nullable().optional(),
        tags: z.array(z.string().max(50)).max(30).nullable().optional(),
        followUpOn: ymd.nullable().optional(),
        note: z.string().max(5000).nullable().optional(),
        personId: z.string().optional().describe('Whose document it is'),
      },
      annotations: { ...WRITE, idempotentHint: true },
    },
    async ({ id, ...rest }) => sd('PATCH', `/api/documents/${enc(id)}`, rest)
  );


  // ── Finança: debts and recurring bills ──
  const money = z.number().positive();
  tool(
    'finance_add_debt',
    {
      title: 'Finança: add a debt',
      description: 'Adds a debt to the Dívidas page. Its payments are the paid entries of categoryId (narrowed by subcategoryId) and/or installmentPlanIds; total and openingPaid are in its currency (BRL default, or USD/EUR/GBP).',
      inputSchema: { name: z.string().min(1).max(200), total: money, currency: z.enum(['BRL', 'USD', 'EUR', 'GBP']).optional(), categoryId: z.string().optional(), subcategoryId: z.string().optional(), installmentPlanIds: z.array(z.string()).max(20).optional(), openingPaid: z.number().min(0).optional().describe('Already paid before it was tracked'), comment: z.string().max(1000).optional() },
      annotations: WRITE,
    },
    async (a) => financeWrite((data) => fm.addDebt(data, a))
  );
  tool(
    'finance_update_debt',
    {
      title: 'Finança: edit a debt',
      description: 'Changes a debt\'s name, total, currency, opening paid, comment or where its payments come from. null clears.',
      inputSchema: { debtId: z.string(), name: z.string().min(1).max(200).optional(), total: money.optional(), currency: z.enum(['BRL', 'USD', 'EUR', 'GBP']).optional(), categoryId: z.string().nullable().optional(), subcategoryId: z.string().nullable().optional(), installmentPlanIds: z.array(z.string()).max(20).nullable().optional(), openingPaid: z.number().min(0).nullable().optional(), comment: z.string().max(1000).nullable().optional() },
      annotations: { ...WRITE, idempotentHint: true },
    },
    async (a) => financeWrite((data) => fm.updateDebt(data, a))
  );
  tool(
    'finance_delete_debt',
    { title: 'Finança: delete a debt', description: 'Removes a debt from the Dívidas page; its payments stay in the budget. Confirm first.', inputSchema: { debtId: z.string() }, annotations: { ...WRITE, destructiveHint: true } },
    async (a) => financeWrite((data) => fm.deleteDebt(data, a))
  );
  tool(
    'finance_add_recurring',
    {
      title: 'Finança: add a recurring bill',
      description: 'A planned payment that repeats (rent, school, a debt installment): Finança creates its entry in each month. months 1-12 (empty: every month), years (empty: every year). A USD/EUR/GBP bill also takes nativeAmount per month.',
      inputSchema: { name: z.string().min(1).max(200), amountBRL: brl, categoryId: z.string(), subcategoryId: z.string().optional(), months: z.array(z.number().int().min(1).max(12)).max(12).optional(), years: z.array(z.number().int().min(2000).max(2100)).max(20).optional(), dueDay: z.number().int().min(1).max(31).optional(), comment: z.string().max(1000).optional(), currency: z.enum(['USD', 'EUR', 'GBP', 'UAH']).optional(), nativeAmount: money.optional(), foreignCardId: z.string().optional().describe('Charged to this card in another currency (finance_foreign_cards): needs nativeAmount, in the card\'s currency'), firstEntryId: z.string().optional().describe('A spending already logged that is the first month of it (e.g. a subscription on the card)'), chargedToCardId: z.string().optional().describe('A subscription charged to this credit card'), paysCardId: z.string().optional().describe('This bill is the fatura of this card') },
      annotations: WRITE,
    },
    async (a) => financeWrite((data) => fm.addRecurring(data, a))
  );
  tool(
    'finance_update_recurring',
    {
      title: 'Finança: change a recurring bill',
      description:
        'Changes a recurring bill (templateId from finance_plans): name, category, due day, comment; amountBRL from amountFrom (YYYY-MM, default this month) on, or only for amountMonths; skipMonths / unskipMonths. ' +
        'Its unpaid entries from now on follow; paid ones and past months keep their amounts. months / years replace when it repeats (empty: always). A bill paid per lesson: finance_set_lessons.',
      inputSchema: {
        templateId: z.string(),
        name: z.string().min(1).max(200).optional(),
        categoryId: z.string().optional(),
        subcategoryId: z.string().nullable().optional(),
        dueDay: z.number().int().min(1).max(31).nullable().optional(),
        comment: z.string().max(1000).nullable().optional(),
        amountBRL: brl.optional(),
        amountFrom: ym.optional(),
        amountMonths: z.array(ym).max(24).optional(),
        nativeAmount: money.optional(),
        skipMonths: z.array(ym).max(24).optional(),
        unskipMonths: z.array(ym).max(24).optional(),
        months: z.array(z.number().int().min(1).max(12)).max(12).optional(),
        years: z.array(z.number().int().min(2000).max(2100)).max(20).optional(),
        foreignCardId: z.string().nullable().optional().describe('Connect it to this card in another currency (finance_foreign_cards), with nativeAmount; null = back to reais from the account'),
        chargedToCardId: z.string().nullable().optional().describe('The credit card it is charged to'),
        paysCardId: z.string().nullable().optional().describe('The card whose fatura it is'),
      },
      annotations: WRITE,
    },
    async (a) => financeWrite((data) => fm.updateRecurring(data, a, today()))
  );

  // ── Investments ──
  const reference = z.object({ label: z.string().min(1).max(100), url: z.string().url().max(500) });
  const assetFields = {
    description: z.string().max(20000).nullable().optional().describe('Shown for Cash, Metals, Land, UA, Debt'),
    descriptionEn: z.string().max(20000).nullable().optional().describe('Stock/Crypto page, English (markdown)'),
    descriptionUa: z.string().max(20000).nullable().optional().describe('Stock/Crypto page, Ukrainian'),
    references: z.array(reference).max(30).nullable().optional().describe('Replaces the links'),
    instrument: z.enum(iw.INSTRUMENTS).nullable().optional(),
    sector: z.string().max(100).nullable().optional(),
    currentPriceUSD: z.number().min(0).nullable().optional(),
  };
  tool(
    'investment_update_asset',
    { title: 'Investments: edit an asset', description: 'Writes an asset\'s description (EN/UA, or description for non-stock classes), links (references replaces, addReferences appends), instrument, sector or price. null clears.', inputSchema: { assetId: z.string(), symbol: z.string().min(1).max(30).optional(), ...assetFields, addReferences: z.array(reference).max(30).optional() }, annotations: { ...WRITE, idempotentHint: true } },
    async (a) => investmentWrite((data) => iw.updateAsset(data, a))
  );
  tool(
    'investment_add_asset',
    { title: 'Investments: add an asset', description: 'Adds an asset (symbol + class) with optional description, links and classification.', inputSchema: { symbol: z.string().min(1).max(30), assetClass: z.enum(iw.CLASSES), ...assetFields }, annotations: WRITE },
    async (a) => investmentWrite((data) => iw.addAsset(data, a))
  );
  tool(
    'investment_add_transaction',
    {
      title: 'Investments: add a transaction',
      description: 'Books one transaction: amount = quantity, rateUSD = USD price per unit (convert first; currency notes what it was quoted in). Dividend: assetId is the cash received, sourceAssetId the payer. ' +
        'For a Buy/Sell, settleCash also moves the cash of the same wallet and class (with an optional commission, in the trade\'s currency), or stablecoinAssetId takes it from / puts it into a stablecoin; without either only the trade itself is booked.',
      inputSchema: { date: ymd, transactionType: z.enum(iw.TYPES), assetId: z.string(), walletId: z.string(), caixinhaId: z.string().optional(), amount: z.number().positive(), rateUSD: z.number().min(0), currency: z.enum(['USD', 'BRL', 'EUR', 'CHF', 'UAH']).optional(), note: z.string().max(1000).optional(), sourceAssetId: z.string().optional(), settleCash: z.boolean().optional(), usdPerCurrency: z.number().positive().optional().describe('With settleCash and a currency other than USD: dollars per unit of it'), commission: z.number().positive().optional(), stablecoinAssetId: z.string().optional(), stablecoinWalletId: z.string().optional().describe('Default: the trade\'s wallet') },
      annotations: WRITE,
    },
    async (a) => investmentWrite((data) => im.addTrade(data, a))
  );
  return server;
}

module.exports = { buildServer, today };
