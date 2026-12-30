// Finança tools beyond the basics in tools.js: the month's Resto, Carteiras, cards, salary,
// setup (categories, cards, plans, caixinhas, savings), shopping list and Garagem.
// Registered by buildServer with the same `tool` wrapper; changes only when canWrite.
const { z } = require('zod');
const { st, byId } = require('./lib');
const month = require('./financeMonth');
const setup = require('./financeSetup');
const lists = require('./financeLists');
const plan = require('./financePlan');
const foreign = require('./financeForeignCards');
const { salaryIncome } = require('./investmentManage');

const ymd = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/);
const ym = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).describe('YYYY-MM');
const brl = z.number().positive().max(10_000_000);
const name = z.string().min(1).max(200);
const note = z.string().max(1000);
const color = z.string().regex(/^#[0-9a-fA-F]{6}$/).describe('#rrggbb');
const id = z.string().min(1).max(200);
const dueDay = z.number().int().min(1).max(31);
const NEW_OR_EDIT = ' Without an id it creates one; with an id it changes only the fields given. null clears an optional field.';

/** How a one-off spending was paid: shared by every tool that logs one. */
const paySource = (people) => ({
  paidWith: z.enum(['account', 'card', 'wallet']).optional().describe('account (default), card (a credit card purchase), or wallet (from a person\'s own wallet, see finance_wallet)'),
  creditCardId: id.optional().describe('With card: which one (finance_reference)'),
  installments: z.number().int().min(1).max(24).optional().describe('With card: parcelas, default 1 (à vista)'),
  walletPerson: z.enum(people.map((p) => p.id)).optional().describe('With wallet: whose wallet'),
});

function registerFinance({ backends, tool, READ, WRITE, canWrite, people, actor, readFinance, financeWrite, investmentWrite, now }) {
  const person = z.enum(people.map((p) => p.id));
  const IDEMPOTENT = { ...WRITE, idempotentHint: true };
  const DESTRUCTIVE = { ...WRITE, destructiveHint: true };
  const ctx = () => ({ today: now(), people });
  // Not actor(): in the wallet tools `person` is whose wallet it is.
  const addedBy = (a) => actor({ forPerson: a.forPerson });

  tool(
    'finance_month',
    {
      title: 'Finança: one month (Resto)',
      description: 'The Dashboard of a month (default: this one): Resto and per-day budget, salary planned / received / still expected with its receipts, bills still to pay (overdue flagged), savings, caixinhas, one-off spending, and untracked money of a finished month. BRL.',
      inputSchema: { month: ym.optional() },
      annotations: READ,
    },
    async (a) => month.monthSummary(await readFinance(), { month: a.month || now().ym }, now())
  );
  tool(
    'finance_wallet',
    {
      title: 'Finança: wallet (Carteiras)',
      description: 'Each household member\'s personal wallet, apart from the shared account: balance, money sent to it and sent back, what they earned and spent from it (by category, item by item) for a month, and every month\'s totals. BRL.',
      inputSchema: { person: person.optional().describe('Whose; default: everyone\'s'), month: ym.optional() },
      annotations: READ,
    },
    async (a) => {
      const doc = await readFinance();
      if (a.person) return month.walletView(doc, a, now(), people);
      return { wallets: people.map((p) => month.walletView(doc, { ...a, person: p.id }, now(), people)) };
    }
  );
  tool(
    'finance_cards',
    {
      title: 'Finança: credit card bills (faturas)',
      description: 'Each credit card\'s fatura from a month on (default: this month and the next): the bill, every purchase, parcela and subscription in it, what is not itemized, and amounts paid ahead (adiantado). BRL.',
      inputSchema: { cardId: id.optional(), month: ym.optional().describe('First fatura month'), months: z.number().int().min(1).max(12).optional().describe('How many, default 2') },
      annotations: READ,
    },
    async (a) => month.cardStatements(await readFinance(), a, now())
  );
  tool(
    'finance_lessons',
    { title: 'Finança: bills paid per lesson', description: 'Recurring bills paid per lesson: weekdays per person, price history, and lessons counted (extra or skipped) and cost for the given months.', inputSchema: { months: z.array(ym).max(12).optional().describe('Default: this month') }, annotations: READ },
    async (a) => ({
      bills: (st(await readFinance(), 'finance-templates').templates || []).filter((t) => t.lessons).map((t) => setup.lessonsView(t, a.months || [now().ym])),
    })
  );
  tool(
    'finance_category_plan',
    {
      title: 'Finança: plan by category',
      description:
        'How much the household wants to spend at most per category and subcategory in a month (default: this one; also next months), and how it is going: spent, already planned, left, over, the usual monthly average, ' +
        'the open shopping list per category and in full, and the income left if every limit is used. Read this before planning a month, or to answer "can I still spend on X". BRL.',
      inputSchema: { month: ym.optional() },
      annotations: READ,
    },
    async (a) => plan.planView(await readFinance(), { month: a.month || now().ym }, now())
  );
  tool(
    'finance_shopping',
    { title: 'Finança: shopping list', description: 'The shopping list: open items with estimate and priority, bought ones with what they cost, dropped ones. BRL.', inputSchema: { status: z.enum(['open', 'bought', 'dropped']).optional() }, annotations: READ },
    async (a) => lists.shoppingView(await readFinance(), a)
  );
  tool(
    'finance_garage',
    {
      title: 'Finança: garage (vehicles)',
      description: 'Each car or motorcycle: details, current km, next revision, costs (total, average per month, each month, per km, by type), fuel consumption, odometer readings and every expense, including the ones read from the budget. BRL.',
      inputSchema: { vehicleId: id.optional(), year: z.number().int().min(1990).max(2100).optional().describe('Only list expenses of this year') },
      annotations: READ,
    },
    async (a) => lists.garageView(await readFinance(), a, now().date)
  );

  // Reaches the internet for the rate only: nothing of the household's is sent.
  const fxRates = () => backends.market.currencyRates(foreign.CURRENCIES);
  tool(
    'finance_foreign_cards',
    {
      title: 'Finança: cards in another currency',
      description: 'Cards held outside Brazil in their own currency (e.g. a Ukrainian credit card in hryvnia, UAH): what is owed, the free limit, interest charged and building up, and a month\'s spends, payments and interest with their ids. Amounts in the card\'s currency, and in BRL where the name says so.',
      inputSchema: { cardId: id.optional().describe('Default: all'), month: ym.optional().describe('Default this month') },
      annotations: { ...READ, openWorldHint: true },
    },
    async (a) => foreign.cardsView(await readFinance(), a, { today: now().date, rates: await fxRates() })
  );

  if (!canWrite) return;

  // ── Cards in another currency ──
  const native = z.number().positive().max(100_000_000);
  const startAmount = z.number().min(0).max(100_000_000);
  tool(
    'finance_save_foreign_card',
    {
      title: 'Finança: add or edit a card in another currency',
      description:
        'A card outside Brazil: name, currency (default UAH), credit limit, interest in % per month (a yearly rate divided by 12), and where it starts: startOwed (debt) or startHolds (own money) at the beginning of startDate (default today). ' +
        'Only movements from that day on count. Ask what is owed and the interest rate if not said. Never ask for or store the card number.' + NEW_OR_EDIT,
      inputSchema: {
        cardId: id.optional(), name: name.optional(), currency: z.enum(foreign.CURRENCIES).optional(), startOwed: startAmount.optional(), startHolds: startAmount.optional(), startDate: ymd.optional(),
        creditLimit: native.nullable().optional(), monthlyRatePercent: z.number().positive().max(100).nullable().optional().describe('3.1 = 3.1% a month'), color: color.optional(),
      },
      annotations: WRITE,
    },
    async (a) => financeWrite((data) => foreign.saveCard(data, a, now().date))
  );
  tool(
    'finance_add_foreign_card_movement',
    {
      title: 'Finança: log a movement on a card in another currency',
      description:
        'kind spend: something bought (needs name and categoryId); payment: money sent from the Brazilian account to pay the card (counts in Resto; ask how many reais left, amountBRL); ' +
        'interest: what the bank charged; topUp: money that reached the card from anywhere else (the account does not change). ' +
        'amount is in the card\'s currency. Without amountBRL the reais come from today\'s rate. Do not also log it with finance_add_spending.',
      inputSchema: {
        cardId: id.optional().describe('Needed only when there are several cards'), kind: z.enum(foreign.KINDS), amount: native, amountBRL: brl.optional(), date: ymd.optional().describe('Default today'),
        time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional().describe('HH:MM (24h)'), name: name.optional(), categoryId: id.optional(), subcategoryId: id.optional(),
      },
      annotations: { ...WRITE, openWorldHint: true },
    },
    async (a) => {
      const rates = a.amountBRL === undefined && a.kind !== 'topUp' ? await fxRates() : null;
      return financeWrite((data) => {
        const r = foreign.addMovement(data, { ...a, date: a.date || now().date }, addedBy(a), { today: now().date, rates });
        if (a.kind !== 'spend') return r;
        return { ...r, categoryPlan: plan.planAfterSpending(data, { categoryId: a.categoryId, subcategoryId: a.subcategoryId, date: r.added.date }, now()) };
      });
    }
  );
  tool(
    'finance_update_foreign_card_movement',
    {
      title: 'Finança: correct a movement on a card in another currency',
      description: 'Changes only the fields given of a spend, payment, interest or topUp (ids from finance_foreign_cards). A new amount without amountBRL keeps the movement\'s own exchange rate. To remove one: finance_delete_entry, or for a topUp finance_delete with kind foreign-card-top-up.',
      inputSchema: { movementId: id, amount: native.optional(), amountBRL: brl.optional(), date: ymd.optional(), name: name.optional(), categoryId: id.optional(), subcategoryId: id.nullable().optional() },
      annotations: IDEMPOTENT,
    },
    async (a) => financeWrite((data) => foreign.updateMovement(data, a, { today: now().date }))
  );

  // ── Wallets, salary ──
  tool(
    'finance_send_to_wallet',
    { title: 'Finança: send money to a wallet', description: 'Records money sent from the shared account to a person\'s own wallet (every household member has one; always say whose). It counts in the month\'s Resto. What they then spend from it is logged with finance_add_spending, paidWith wallet.', inputSchema: { person: person.optional(), amountBRL: brl, date: ymd.optional().describe('Default today'), note: name.optional() }, annotations: WRITE },
    async (a) => financeWrite((data) => month.sendToWallet(data, { ...a, date: a.date || now().date }, addedBy(a), people))
  );
  tool(
    'finance_return_from_wallet',
    { title: 'Finança: send money back from a wallet', description: 'Records money a person sent back from their wallet to the account (the opposite of finance_send_to_wallet). It returns to the Resto of the month of its date and leaves the wallet\'s balance; it is not income or salary. Give a positive amount. Fix it with finance_update_entry, remove it with finance_delete_entry.', inputSchema: { person: person.optional().describe('Whose wallet it came from'), amountBRL: brl, date: ymd.optional().describe('Default today'), note: name.optional() }, annotations: WRITE },
    async (a) => financeWrite((data) => month.returnFromWallet(data, { ...a, date: a.date || now().date }, addedBy(a), people))
  );
  tool(
    'finance_add_wallet_earning',
    { title: 'Finança: log a wallet earning', description: 'Records money the person of a wallet earned on their own; it adds to the wallet\'s balance, not to the household salary.', inputSchema: { person: person.optional(), amountBRL: brl, from: name.describe('Where it came from'), date: ymd.optional() }, annotations: WRITE },
    async (a) => financeWrite((data) => month.addEarning(data, { ...a, date: a.date || now().date }, addedBy(a), people))
  );
  tool(
    'finance_set_salary',
    {
      title: 'Finança: plan the salary',
      description:
        'Sets a month\'s expected salary in reais (plannedBRL), or in dollars (salaryUSD, converted at the current rate; 0 goes back to reais). Only that month changes: call it once per month. ' +
        'complete: no more salary is coming this month, even below the plan (false reopens). keptLeftoverBRL: for a finished month, how much of the leftover really stayed in the account.',
      inputSchema: { month: ym.optional().describe('Default this month'), plannedBRL: z.number().min(0).max(10_000_000).optional(), salaryUSD: z.number().min(0).max(1_000_000).optional(), complete: z.boolean().optional(), keptLeftoverBRL: z.number().min(0).max(10_000_000).nullable().optional() },
      annotations: IDEMPOTENT,
    },
    async (a) => financeWrite((data) => month.setSalary(data, a, now()))
  );
  tool(
    'finance_add_salary_receipt',
    {
      title: 'Finança: log salary received',
      description: 'Records salary that landed; several receipts in a month add up. With amountUSD and toInvestments it is also logged as income in Investments (never twice).',
      inputSchema: { amountBRL: brl, date: ymd.optional(), month: ym.optional().describe('The month it belongs to, default that of the date'), amountUSD: z.number().positive().max(1_000_000).optional(), rate: z.number().positive().max(1000).optional().describe('BRL per USD, default amountBRL / amountUSD'), toInvestments: z.boolean().optional() },
      annotations: WRITE,
    },
    async (a) => {
      const date = a.date || now().date;
      const r = await financeWrite((data) => month.addReceipt(data, { ...a, date }));
      if (!a.toInvestments) return r;
      try {
        return { ...r, investments: await investmentWrite((data) => salaryIncome(data, { id: r.added, date, amountUSD: a.amountUSD })) };
      } catch (err) {
        // The receipt is saved: say so instead of failing, or a retry would log it twice.
        return { ...r, investments: { added: false, reason: `the receipt is saved in Finança, but Investments refused the income: ${err.message}` } };
      }
    }
  );

  // ── Setup ──
  tool(
    'finance_save_category',
    { title: 'Finança: add or edit a category', description: 'A budget category: name, emoji, colour.' + NEW_OR_EDIT, inputSchema: { categoryId: id.optional(), name: name.optional(), icon: z.string().max(16).nullable().optional(), color: color.optional() }, annotations: WRITE },
    async (a) => financeWrite((data) => setup.saveCategory(data, a))
  );
  tool(
    'finance_save_subcategory',
    { title: 'Finança: add or rename a subcategory', description: 'Adds a subcategory to a category (categoryId), or renames one (subcategoryId).', inputSchema: { subcategoryId: id.optional(), categoryId: id.optional(), name }, annotations: WRITE },
    async (a) => financeWrite((data) => setup.saveSubcategory(data, a))
  );
  tool(
    'finance_move_category',
    { title: 'Finança: refile a category', description: 'Moves everything filed under a category (or one of its subcategories): entries, recurring bills and installment plans, to another. Confirm first: it touches all months.', inputSchema: { fromCategoryId: id, fromSubcategoryId: id.optional(), toCategoryId: id, toSubcategoryId: id.optional() }, annotations: DESTRUCTIVE },
    async (a) => financeWrite((data) => setup.moveCategory(data, a))
  );
  tool(
    'finance_save_card',
    { title: 'Finança: add or edit a credit card', description: 'A credit card: name, last four digits (never the full number), closing day, due day, limit. The closing day decides which fatura a purchase falls in.' + NEW_OR_EDIT, inputSchema: { cardId: id.optional(), name: name.optional(), lastFour: z.string().regex(/^\d{4}$/).nullable().optional(), closingDay: dueDay.nullable().optional(), dueDay: dueDay.nullable().optional(), creditLimitBRL: brl.nullable().optional(), color: color.optional() }, annotations: WRITE },
    async (a) => financeWrite((data) => setup.saveCard(data, a, now()))
  );
  tool(
    'finance_save_installment_plan',
    {
      title: 'Finança: add or edit an installment plan',
      description: 'A parcelamento: creates one entry per month. Give totalBRL or monthlyBRL, months and start. creditCardId when the parcelas are charged to a card. For a new card purchase in parcelas use finance_add_spending instead.' + NEW_OR_EDIT,
      inputSchema: { planId: id.optional(), name: name.optional(), categoryId: id.optional(), subcategoryId: id.nullable().optional(), totalBRL: brl.optional(), monthlyBRL: brl.optional(), months: z.number().int().min(1).max(360).optional(), start: ym.optional(), dueDay: dueDay.nullable().optional(), creditCardId: id.nullable().optional(), color: color.optional(), comment: note.nullable().optional() },
      annotations: WRITE,
    },
    async (a) => financeWrite((data) => setup.savePlan(data, a, now()))
  );
  tool(
    'finance_set_lessons',
    {
      title: 'Finança: bill paid per lesson',
      description: 'Makes a recurring bill count lessons: who goes on which weekdays and the price of one, from a month on. adjust adds (+1) or skips (-1) lessons in a month, on top of earlier adjustments. stop goes back to a fixed amount. Unpaid months are recalculated.',
      inputSchema: {
        templateId: id,
        people: z.array(z.object({ personId: id, name, weekdays: z.array(z.enum(setup.WEEKDAYS)).min(1).max(7) })).max(10).optional().describe('Replaces the schedule'),
        perLessonBRL: brl.optional(),
        priceFrom: ym.optional().describe('Default: this month (all months for a first price)'),
        adjust: z.array(z.object({ personId: id, month: ym, lessons: z.number().int().min(-31).max(31), note: z.string().max(200).optional() })).max(24).optional(),
        stop: z.boolean().optional(),
      },
      annotations: WRITE,
    },
    async (a) => financeWrite((data) => setup.setLessons(data, a, now()))
  );
  tool(
    'finance_save_caixinha',
    { title: 'Finança: add, edit or close a caixinha', description: 'A caixinha: name, the credit card whose faturas it pays, target. closed true returns what is left to the account and closes it; false reopens it.' + NEW_OR_EDIT, inputSchema: { caixinhaId: id.optional(), name: name.optional(), cardId: id.nullable().optional(), targetBRL: brl.nullable().optional(), color: color.optional(), closed: z.boolean().optional(), date: ymd.optional() }, annotations: WRITE },
    async (a) => financeWrite((data) => setup.saveCaixinha(data, { ...a, date: a.date || now().date }))
  );

  // ── Savings ──
  tool(
    'finance_save_savings_wallet',
    { title: 'Finança: add or edit a savings wallet', description: 'A Poupança wallet: name, currency, and the Investments wallets it follows (ids from finance_savings investmentWallets; empty list = none). hideInYear / showInYear: whether that year\'s grid shows it.' + NEW_OR_EDIT, inputSchema: { walletId: id.optional(), name: name.optional(), color: color.optional(), currency: z.enum(['BRL', 'USD', 'EUR', 'GBP', 'UAH']).optional(), linkedInvestmentWalletIds: z.array(id).max(20).optional(), hideInYear: z.number().int().min(2000).max(2100).optional(), showInYear: z.number().int().min(2000).max(2100).optional() }, annotations: WRITE },
    async (a) => financeWrite((data) => setup.saveSavingsWallet(data, a))
  );
  tool(
    'finance_save_savings_goal',
    { title: 'Finança: add or edit a savings goal', description: 'A target amount to save, reached by one or more savings wallets (walletIds replaces the list).' + NEW_OR_EDIT, inputSchema: { goalId: id.optional(), name: name.optional(), targetBRL: brl.optional(), walletIds: z.array(id).max(20).optional(), color: color.optional() }, annotations: WRITE },
    async (a) => financeWrite((data) => setup.saveSavingsGoal(data, a))
  );
  tool(
    'finance_plan_savings',
    { title: 'Finança: plan savings', description: 'Sets how much to save in a savings wallet for one or more months (negative = a planned withdrawal), or countingFrom: the month from which savings count toward the goals (null = all history).', inputSchema: { walletId: id.optional(), months: z.array(ym).max(24).optional(), plannedBRL: z.number().min(-10_000_000).max(10_000_000).optional(), comment: note.nullable().optional(), countingFrom: ym.nullable().optional() }, annotations: IDEMPOTENT },
    async (a) => financeWrite((data) => setup.planSavings(data, a))
  );
  tool(
    'finance_add_savings_movement',
    { title: 'Finança: log money saved', description: 'Records a deposit into or withdrawal from a savings wallet. A wallet in another currency also needs nativeAmount.', inputSchema: { walletId: id, type: z.enum(['deposit', 'withdrawal']), amountBRL: brl, date: ymd.optional(), month: ym.optional().describe('The month it counts in, default that of the date'), nativeAmount: z.number().positive().optional(), comment: note.optional() }, annotations: WRITE },
    async (a) => financeWrite((data) => setup.addSavingMovement(data, { ...a, date: a.date || now().date }))
  );

  // ── Plan by category ──
  tool(
    'finance_set_category_plan',
    {
      title: 'Finança: set the plan by category',
      description:
        'Sets how much to spend at most (limitBRL) on one or more categories or subcategories, in one call. It holds from the month on, every month, until changed; onlyThisMonth keeps it to that month. ' +
        'limitBRL null removes a limit. Read finance_category_plan first (averages, bills already planned, income, shopping list) and agree the amounts with the person. A wallet is planned like any category: categoryId cat-wallet-<person id>. It is a ceiling: it adds no bills (finance_add_planned does).',
      inputSchema: {
        month: ym.optional().describe('Default this month; not a finished one'),
        onlyThisMonth: z.boolean().optional(),
        limits: z.array(z.object({ categoryId: id, subcategoryId: id.optional(), limitBRL: z.number().min(0).max(10_000_000).nullable(), note: note.nullable().optional() })).min(1).max(100),
      },
      annotations: IDEMPOTENT,
    },
    async (a) => financeWrite((data) => plan.setLimits(data, { ...a, month: a.month || now().ym }, now(), people))
  );

  // ── Shopping list, Garagem ──
  tool(
    'finance_add_to_shopping_list',
    {
      title: 'Finança: add to the shopping list',
      description:
        'Adds one or more things to buy ("add milk to the shopping list"). Only the name is required, so add it right away without asking for the rest: give the category from finance_reference and a rough estimate when you can tell them; ' +
        'without them the last time it was bought is used. Something already open on the list is not added twice.',
      inputSchema: {
        items: z.array(z.object({ name, categoryId: id.optional(), subcategoryId: id.optional(), estimateBRL: z.number().min(0).max(10_000_000).optional(), priority: z.enum(lists.PRIORITIES).optional().describe('Default need'), note: note.optional(), link: z.string().max(2000).optional() })).min(1).max(100),
      },
      annotations: IDEMPOTENT,
    },
    async (a) => financeWrite((data) => lists.addItems(data, a, now().date))
  );
  tool(
    'finance_save_shopping_item',
    { title: 'Finança: add or edit a shopping item', description: 'An item to buy: estimate, category, priority, link. status open / dropped / bought (already paid elsewhere: paidBRL, boughtDate, or entryId of the spending). To put new things on the list use finance_add_to_shopping_list; to buy one and log the spending in one go, finance_buy_shopping_item.' + NEW_OR_EDIT, inputSchema: { itemId: id.optional(), name: name.optional(), categoryId: id.optional(), subcategoryId: id.nullable().optional(), estimateBRL: z.number().min(0).max(10_000_000).optional(), priority: z.enum(lists.PRIORITIES).optional(), note: note.nullable().optional(), link: z.string().max(2000).nullable().optional(), status: z.enum(['open', 'bought', 'dropped']).optional(), paidBRL: brl.optional(), boughtDate: ymd.optional(), entryId: id.nullable().optional() }, annotations: WRITE },
    async (a) => financeWrite((data) => lists.saveItem(data, { ...a, boughtDate: a.boughtDate || now().date }))
  );
  tool(
    'finance_buy_shopping_item',
    { title: 'Finança: buy a shopping item', description: 'Marks an item of the shopping list as bought and logs its spending (default: the estimate) in the budget, linked to it.', inputSchema: { itemId: id, paidBRL: brl.optional(), date: ymd.optional(), ...paySource(people) }, annotations: WRITE },
    async (a) =>
      financeWrite((data) => {
        const date = a.date || now().date;
        const r = lists.buyItem(data, { itemId: a.itemId, paidBRL: a.paidBRL, date, paidWith: a.paidWith, creditCardId: a.creditCardId, installments: a.installments, walletPerson: a.walletPerson }, actor(a), ctx());
        return { ...r, categoryPlan: plan.planAfterSpending(data, { ...r.spending, date, installments: a.installments, firstFatura: r.firstFatura }, now()) };
      })
  );
  const km = z.number().min(0).max(3_000_000);
  tool(
    'finance_save_vehicle',
    {
      title: 'Finança: add or edit a vehicle, or update its km',
      description: 'A car or motorcycle of the garage. odometerKm logs a km reading. budgetCategoryId: the budget category whose entries are this vehicle\'s costs.' + NEW_OR_EDIT,
      inputSchema: {
        vehicleId: id.optional(), odometerKm: km.optional(), odometerDate: ymd.optional(), name: name.optional(), kind: z.enum(['car', 'moto']).optional(), make: name.optional(), model: name.optional(),
        year: z.number().int().min(1900).max(2100).optional(), color: color.optional(), colorName: name.nullable().optional(), plate: z.string().max(20).nullable().optional(), purchaseDate: ymd.optional(), purchaseOdometer: km.optional(),
        tankLiters: z.number().positive().max(1000).nullable().optional().describe('Litres the tank holds'), purchasePriceBRL: brl.nullable().optional(), revisionEveryKm: z.number().int().min(500).max(100_000).optional(), revisionEveryMonths: z.number().int().min(1).max(60).optional(), firstRegistration: ymd.nullable().optional(),
        sold: z.boolean().nullable().optional(), soldDate: ymd.nullable().optional(), salePriceBRL: brl.nullable().optional(), ipva: z.object({ state: z.string().length(2), rate: z.number().min(0).max(0.1).describe('0.02 = 2%') }).nullable().optional(),
        budgetCategoryId: id.nullable().optional(), budgetExcludedSubcategoryIds: z.array(id).max(50).optional(),
      },
      annotations: WRITE,
    },
    async (a) => financeWrite((data) => lists.saveVehicle(data, { ...a, odometerDate: a.odometerDate || now().date }))
  );
  tool(
    'finance_save_vehicle_expense',
    {
      title: 'Finança: add or edit a vehicle expense',
      description:
        'A revision, repair, tax… of a vehicle, done or planned (filling up: finance_log_fuel). inBudget true also logs it as a spending in the budget (only when it is not there yet; an entry of the vehicle\'s budget category already shows here by itself). ' +
        'For an expense read from the budget (id "budget:…", give vehicleId too) only type, km, litres, fullTank and hide can be set here.' + NEW_OR_EDIT,
      inputSchema: {
        expenseId: id.optional(), vehicleId: id.optional(), type: z.enum(lists.EXPENSE_TYPES).nullable().optional(), title: name.optional(), amountBRL: z.number().min(0).max(10_000_000).optional(), date: ymd.optional(), odometer: km.nullable().optional(),
        liters: z.number().positive().max(500).nullable().optional(), fullTank: z.boolean().nullable().optional(), note: note.nullable().optional(), status: z.enum(['done', 'planned']).optional(), inBudget: z.boolean().optional(),
        categoryId: id.optional().describe('Budget category when inBudget; default by type'), subcategoryId: id.optional(), hide: z.boolean().optional(),
      },
      annotations: WRITE,
    },
    async ({ forPerson, ...a }) => financeWrite((data) => lists.saveExpense(data, a, actor({ forPerson }), ctx()))
  );

  // ── Deletes ──
  const DELETES = {
    'salary-receipt': (data, a) => month.deleteReceipt(data, a.id),
    'wallet-earning': (data, a) => {
      const s = data['finance-entries']?.state || {};
      const x = byId(s.walletEarnings, a.id, 'wallet earning', 'finance_wallet');
      s.walletEarnings = s.walletEarnings.filter((y) => y !== x);
      return { deleted: x.note };
    },
    category: (data, a) => setup.deleteCategory(data, a.id),
    subcategory: (data, a) => setup.deleteSubcategory(data, a.id),
    'credit-card': (data, a) => setup.deleteCard(data, a.id),
    'installment-plan': (data, a) => setup.deletePlan(data, a.id, now()),
    'recurring-bill': (data, a) => setup.deleteRecurring(data, a.id),
    'foreign-card': (data, a) => foreign.deleteCard(data, a.id),
    'foreign-card-top-up': (data, a) => foreign.deleteTopUp(data, a.id),
    caixinha: (data, a) => setup.deleteCaixinha(data, a.id),
    'savings-wallet': (data, a) => setup.deleteSavingsWallet(data, a.id),
    'savings-goal': (data, a) => setup.deleteSavingsGoal(data, a.id),
    'savings-movement': (data, a) => setup.deleteSavingMovement(data, a.id),
    'shopping-item': (data, a) => lists.deleteItem(data, a.id),
    vehicle: (data, a) => lists.deleteVehicle(data, a.id),
    'vehicle-expense': (data, a) => lists.deleteExpense(data, a.id, a.alsoInBudget, ctx()),
  };
  tool(
    'finance_delete',
    {
      title: 'Finança: delete something else',
      description:
        'Deletes one item by kind and id. What happens to the rest: a category must be empty first (finance_move_category); a credit card, recurring bill or savings goal leaves its entries in place; an installment plan takes its parcelas with it; ' +
        'a caixinha, savings wallet or vehicle takes its own history; a card in another currency must have no movements. Budget entries: finance_delete_entry; debts: finance_delete_debt; caixinha movements: finance_caixinha_delete_movement. Always confirm with the person first.',
      inputSchema: { kind: z.enum(Object.keys(DELETES)), id, alsoInBudget: z.boolean().optional().describe('For a vehicle-expense: also delete its spending in the budget') },
      annotations: DESTRUCTIVE,
    },
    async (a) => financeWrite((data) => DELETES[a.kind](data, a))
  );
}

module.exports = { registerFinance, paySource };
