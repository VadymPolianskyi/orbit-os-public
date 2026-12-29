// Pure functions over the apps' stored data: what each MCP tool returns, and the few
// changes ChatGPT may make. Documents are sync-server's `{ "<storage key>": {state, version} }`.
//
// Conventions of the answers:
// - Finança stores integer centavos; answers give reais as numbers with a `BRL` suffix.
//   Investments are already USD floats (`USD` suffix).
// - Months are "YYYY-MM", days "YYYY-MM-DD"; `from` / `to` are inclusive and either form.
// - Ids are returned so a follow-up call (or a change) can name the exact item.

const { InputError, st, reais, compact, newId, ymKey: ym } = require('./lib');
const { isWalletReturn, isCountable, amountOf, faturaCardOf } = require('./financeRules');

const round = (n, d = 2) => (Number.isFinite(n) ? Math.round(n * 10 ** d) / 10 ** d : n);

/** Inclusive range test for "YYYY-MM" or "YYYY-MM-DD" values; a bound may be either form. */
function inRange(value, from, to) {
  if (!value) return false;
  if (from && value < from && !from.startsWith(value)) return false;
  if (to && value.slice(0, to.length) > to) return false;
  return true;
}

function page(rows, { limit = 500, offset = 0 } = {}) {
  const lim = Math.max(1, Math.min(Number(limit) || 500, 2000));
  const off = Math.max(0, Number(offset) || 0);
  return {
    total: rows.length,
    offset: off,
    limit: lim,
    returned: Math.min(lim, Math.max(0, rows.length - off)),
    rows: rows.slice(off, off + lim),
  };
}

// ── Finança ────────────────────────────────────────────────────────────────

function financeNames(doc) {
  const { categories = [], subcategories = [] } = st(doc, 'finance-categories');
  const cards = st(doc, 'finance-credit-cards').cards || [];
  return {
    category: new Map(categories.map((c) => [c.id, c.name])),
    subcategory: new Map(subcategories.map((s) => [s.id, s.name])),
    foreignCard: new Map((st(doc, 'finance-foreign-wallets').wallets || []).map((w) => [w.id, w.name])),
    cards,
    card: new Map(cards.map((c) => [c.id, c.name])),
  };
}

function financeReference(doc) {
  const { categories = [], subcategories = [] } = st(doc, 'finance-categories');
  const savings = st(doc, 'finance-savings');
  return {
    note: 'Amounts in reais (BRL). Category, subcategory, card, caixinha and savings ids are what the finance_* change tools take. Closed caixinhas are marked.',
    categories: categories.map((c) => ({
      id: c.id,
      name: c.name,
      icon: c.icon,
      subcategories: subcategories.filter((s) => s.categoryId === c.id).map((s) => ({ id: s.id, name: s.name })),
    })),
    creditCards: (st(doc, 'finance-credit-cards').cards || []).map((c) =>
      compact({ id: c.id, name: c.name, lastFour: c.lastFour, dueDay: c.dueDay, closingDay: c.closingDay, creditLimitBRL: reais(c.creditLimit) })
    ),
    foreignCards: (st(doc, 'finance-foreign-wallets').wallets || []).map((w) => ({ id: w.id, name: w.name, currency: w.currency })),
    caixinhas: (st(doc, 'finance-caixinhas').caixinhas || []).map((c) => compact({ id: c.id, name: c.name, cardId: c.cardId, closed: c.closedAt })),
    savingsWallets: (savings.goals || []).map((g) => ({ id: g.id, name: g.name })),
    savingsGoals: (savings.targets || []).map((t) => compact({ id: t.id, name: t.name, targetBRL: reais(t.targetAmount) })),
    recurringTemplates: (st(doc, 'finance-templates').templates || []).map((t) =>
      compact({
        id: t.id,
        name: t.name,
        categoryId: t.categoryId,
        plannedBRL: reais(t.plannedAmount),
        perLesson: t.lessons ? true : undefined,
        chargedToCardId: t.creditCardId,
        paysCardId: t.paysCardId,
        dueDay: t.dueDayOfMonth,
      })
    ),
    installmentPlans: (st(doc, 'finance-installments').plans || []).map((p) =>
      compact({
        id: p.id,
        name: p.name,
        totalBRL: reais(p.totalAmount),
        monthlyBRL: reais(p.monthlyAmount),
        months: p.numberOfMonths,
        start: ym(p.startYear, p.startMonth),
        creditCardId: p.creditCardId,
      })
    ),
    debts: (st(doc, 'finance-debts').debts || []).map((d) =>
      compact({ id: d.id, name: d.name, currency: d.currency, total: reais(d.totalAmount), comment: d.comment })
    ),
    vehicles: (st(doc, 'finance-vehicles').vehicles || []).map((v) =>
      compact({ id: v.id, name: v.name, kind: v.kind, make: v.make, model: v.model, year: v.year, purchasePriceBRL: reais(v.purchasePrice) })
    ),
    shoppingList: (st(doc, 'finance-shopping').items || []).map((i) =>
      compact({ id: i.id, name: i.name, estimateBRL: reais(i.estimate), priority: i.priority, status: i.status })
    ),
  };
}

function entryRow(e, names) {
  return compact({
    id: e.id,
    month: ym(e.year, e.month),
    category: names.category.get(e.categoryId) || e.categoryId,
    categoryId: e.categoryId,
    subcategoryId: e.subcategoryId,
    subcategory: e.subcategoryId ? names.subcategory.get(e.subcategoryId) || e.subcategoryId : undefined,
    name: e.name,
    plannedBRL: reais(e.plannedAmount),
    actualBRL: reais(e.actualAmount),
    paid: e.isPaid,
    paidDate: e.paidDate,
    paidTime: e.paidTime,
    dueDay: e.dueDayOfMonth,
    kind: e.refundOf
      ? 'refund'
      : e.isQuickExpense
      ? 'quick-spending'
      : e.linkedCreditCardId || faturaCardOf(e, names.cards)
        ? 'card-bill'
        : e.creditCardId
          ? 'card-charge'
          : e.installmentPlanId
            ? 'installment'
            : e.templateId
              ? 'recurring'
              : 'planned',
    creditCard: names.card.get(e.creditCardId || e.linkedCreditCardId || faturaCardOf(e, names.cards)),
    creditCardId: e.creditCardId,
    paidOnCard: e.paidOnCard,
    installmentPlanId: e.purchaseInstallmentPlanId || e.installmentPlanId,
    recurringId: e.templateId,
    foreignCard: names.foreignCard.get(e.paidFromWallet) || names.foreignCard.get(e.walletTransferTo),
    cardInterest: e.cardInterest,
    paidFromWallet: e.paidFromWallet,
    sentToWallet: isWalletReturn(e) ? undefined : e.walletTransferTo,
    returnedFromWallet: isWalletReturn(e) ? e.walletTransferTo : undefined,
    refundOf: e.refundOf,
    currency: e.currency,
    nativePlanned: e.currency ? reais(e.nativePlannedAmount) : undefined,
    nativePaid: reais(e.nativePaidAmount),
    paidAheadForLaterBRL: e.advancedTo?.length ? reais(e.advancedTo.reduce((a, x) => a + x.amount, 0)) : undefined,
    addedBy: e.addedBy,
    comment: typeof e.comment === 'string' ? e.comment : undefined,
  });
}

function financeEntries(doc, { from, to, categoryId, subcategoryId, creditCardId, wallet, paid, addedBy, search, kind, limit, offset } = {}) {
  const names = financeNames(doc);
  const needle = search?.toLowerCase();
  const rows = (st(doc, 'finance-entries').entries || [])
    .filter((e) => inRange(ym(e.year, e.month), from, to))
    .filter((e) => !categoryId || e.categoryId === categoryId)
    .filter((e) => !subcategoryId || e.subcategoryId === subcategoryId)
    .filter((e) => !creditCardId || e.creditCardId === creditCardId)
    .filter((e) => !wallet || e.paidFromWallet === wallet || e.walletTransferTo === wallet)
    .filter((e) => paid === undefined || !!e.isPaid === paid)
    .filter((e) => !addedBy || e.addedBy === addedBy)
    .map((e) => entryRow(e, names))
    .filter((r) => !kind || r.kind === kind)
    .filter((r) => !needle || `${r.name} ${r.comment || ''} ${r.category} ${r.subcategory || ''}`.toLowerCase().includes(needle))
    .sort((a, b) => b.month.localeCompare(a.month) || `${b.paidDate || ''} ${b.paidTime || ''}`.localeCompare(`${a.paidDate || ''} ${a.paidTime || ''}`));
  return {
    note:
      'kind: card-charge = a purchase on a credit card, already counted inside that card\'s card-bill; ' +
      'never add both or the money is counted twice. quick-spending = logged ad-hoc, outside the planned board. ' +
      'refund = an estorno: money back from the purchase in refundOf, a negative amount in the month it came back. ' +
      'paidFromWallet = spent from that person\'s wallet (the money already left the account when it was sent there: sentToWallet), so never add those two either. ' +
      'foreignCard = it belongs to a card in another currency (finance_foreign_cards), nativePaid is the amount in that currency. ' +
      'returnedFromWallet = money that person sent back to the account: a negative amount in the month it came back.',
    ...page(rows, { limit, offset }),
  };
}

/** Month by month: salary and how the money went, counted the way Finança counts it. */
function financeMonths(doc, { from, to } = {}) {
  const names = financeNames(doc);
  const { entries = [], monthConfigs = [] } = st(doc, 'finance-entries');
  const months = new Map();
  const get = (key) => {
    if (!months.has(key)) months.set(key, { month: key, byCategory: {} });
    return months.get(key);
  };
  for (const c of monthConfigs) {
    const key = ym(c.year, c.month);
    if (!inRange(key, from, to)) continue;
    Object.assign(get(key), compact({ plannedSalaryBRL: reais(c.plannedSalary), receivedSalaryBRL: reais(c.actualSalary) }));
  }
  for (const e of entries) {
    const key = ym(e.year, e.month);
    if (!inRange(key, from, to)) continue;
    if (!isCountable(e)) continue; // a card charge or a wallet spend: its money left with the fatura / the transfer
    const m = get(key);
    const amount = amountOf(e);
    if (!e.isQuickExpense) m.planned = (m.planned || 0) + (e.plannedAmount || 0);
    if (e.isPaid) {
      m.spent = (m.spent || 0) + amount;
      const cat = names.category.get(e.categoryId) || e.categoryId;
      m.byCategory[cat] = (m.byCategory[cat] || 0) + amount;
      if (e.isQuickExpense) m.quick = (m.quick || 0) + amount;
    } else {
      // A partial payment already left the account.
      const paid = e.actualAmount || 0;
      if (paid) {
        const cat = names.category.get(e.categoryId) || e.categoryId;
        m.spent = (m.spent || 0) + paid;
        m.byCategory[cat] = (m.byCategory[cat] || 0) + paid;
      }
      m.unpaid = (m.unpaid || 0) + Math.max(0, (e.plannedAmount || 0) - paid);
    }
  }
  const rows = [...months.values()]
    .map((m) =>
      compact({
        month: m.month,
        plannedSalaryBRL: m.plannedSalaryBRL,
        receivedSalaryBRL: m.receivedSalaryBRL,
        plannedBRL: reais(m.planned || 0),
        spentBRL: reais(m.spent || 0),
        quickSpendingBRL: reais(m.quick || 0),
        stillToPayBRL: reais(m.unpaid || 0),
        spentByCategoryBRL: Object.fromEntries(
          Object.entries(m.byCategory)
            .sort((a, b) => b[1] - a[1])
            .map(([k, v]) => [k, reais(v)])
        ),
      })
    )
    .sort((a, b) => a.month.localeCompare(b.month));
  return {
    note: 'spentBRL is what left the account: card charges are left out (their fatura holds them), and so are spends from someone\'s wallet (the transfer to it counts). Savings are not spending (see finance_savings).',
    months: rows,
  };
}

// ── Investments ────────────────────────────────────────────────────────────

function investmentReference(doc) {
  const wallets = st(doc, 'investment-wallets').wallets || [];
  const assets = st(doc, 'investment-assets').assets || [];
  return {
    note: 'Values are in USD (the app\'s unit of account). `rate` on a transaction is the price per unit in USD.',
    wallets: wallets.map((w) => compact({ id: w.id, name: w.name, defaultCurrency: w.defaultCurrency, hidden: w.hidden || undefined, caixinhas: w.caixinhas?.length ? w.caixinhas : undefined })),
    assets: assets.map((a) => compact({ id: a.id, symbol: a.symbol, assetClass: a.assetClass, description: a.descriptionEn })),
    staking: (st(doc, 'investment-staking').positions || []).map((p) =>
      compact({ ...p, symbol: assets.find((a) => a.id === p.assetId)?.symbol })
    ),
  };
}

function investmentTransactions(doc, { from, to, assetClass, walletId, assetId, type, limit, offset } = {}) {
  const wallets = new Map((st(doc, 'investment-wallets').wallets || []).map((w) => [w.id, w.name]));
  const boxes = new Map((st(doc, 'investment-wallets').wallets || []).flatMap((w) => (w.caixinhas || []).map((c) => [c.id, c.name])));
  const assets = new Map((st(doc, 'investment-assets').assets || []).map((a) => [a.id, a.symbol]));
  const rows = (st(doc, 'investment-transactions').transactions || [])
    .filter((t) => inRange(t.date?.slice(0, 10), from, to))
    .filter((t) => (!assetClass || t.assetClass === assetClass) && (!walletId || t.walletId === walletId))
    .filter((t) => (!assetId || t.assetId === assetId) && (!type || t.transactionType === type))
    .sort((a, b) => b.date.localeCompare(a.date))
    .map((t) =>
      compact({
        id: t.id,
        date: t.date?.slice(0, 10),
        type: t.transactionType,
        assetClass: t.assetClass,
        asset: assets.get(t.assetId) || t.assetId,
        assetId: t.assetId,
        wallet: wallets.get(t.walletId) || t.walletId,
        walletId: t.walletId,
        caixinha: t.caixinhaId ? boxes.get(t.caixinhaId) || t.caixinhaId : undefined,
        caixinhaId: t.caixinhaId,
        paidBy: t.sourceAssetId ? assets.get(t.sourceAssetId) || t.sourceAssetId : undefined,
        linkGroupId: t.linkGroupId,
        amount: t.amount,
        rateUSD: t.rate,
        valueUSD: Number.isFinite(t.amount) && Number.isFinite(t.rate) ? round(t.amount * t.rate) : undefined,
        currency: t.currency,
        note: t.note,
      })
    );
  return page(rows, { limit, offset });
}

function investmentIncome(doc, { from, to } = {}) {
  return (st(doc, 'investment-income').records || [])
    .filter((r) => inRange(r.month, from, to))
    .sort((a, b) => a.month.localeCompare(b.month))
    .map((r) => compact({ id: r.id, month: r.month, amountUSD: round(r.amountUSD), note: r.note }));
}

/** Portfolio value per asset class over time: the last snapshot of each month (or day/week). */
function investmentHistory(doc, { from, to, assetClass, every = 'month' } = {}) {
  const bucket = (date) => (every === 'day' ? date : every === 'week' ? isoWeekStart(date) : date.slice(0, 7));
  const last = new Map();
  for (const s of st(doc, 'investment-snapshots').snapshots || []) {
    const date = s.date?.slice(0, 10);
    if (!inRange(date, from, to) || (assetClass && s.assetClass !== assetClass)) continue;
    const key = `${bucket(date)}|${s.assetClass}`;
    const prev = last.get(key);
    if (!prev || prev.date < date) last.set(key, { date, assetClass: s.assetClass, valueUSD: s.totalValueUSD });
  }
  const byPeriod = new Map();
  for (const [key, v] of last) {
    const period = key.split('|')[0];
    if (!byPeriod.has(period)) byPeriod.set(period, { period, totalUSD: 0, byClassUSD: {} });
    const p = byPeriod.get(period);
    p.byClassUSD[v.assetClass] = round(v.valueUSD);
    p.totalUSD = round(p.totalUSD + v.valueUSD);
  }
  return [...byPeriod.values()].sort((a, b) => a.period.localeCompare(b.period));
}

function isoWeekStart(date) {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}

// ── Fitness ────────────────────────────────────────────────────────────────

const FITNESS_KINDS = ['food', 'workouts', 'body', 'supplements'];

function fitnessLog(doc, { from, to, kinds = FITNESS_KINDS } = {}) {
  const out = {};
  const byDate = (rows) => rows.filter((r) => inRange(r.date, from, to)).sort((a, b) => a.date.localeCompare(b.date));
  if (kinds.includes('food')) {
    const food = byDate(st(doc, 'fitness-food').entries || []).map(({ per100g, categoryBreakdown, ...e }) => e);
    const days = new Map();
    for (const f of food) {
      const d = days.get(f.date) || { date: f.date, calories: 0, protein: 0, carbs: 0, fat: 0 };
      d.calories += f.calories || 0;
      d.protein += f.protein || 0;
      d.carbs += f.carbs || 0;
      d.fat += f.fat || 0;
      days.set(f.date, d);
    }
    out.dailyTotals = [...days.values()].map((d) => ({
      date: d.date,
      calories: Math.round(d.calories),
      protein: round(d.protein, 1),
      carbs: round(d.carbs, 1),
      fat: round(d.fat, 1),
    }));
    out.food = food;
  }
  if (kinds.includes('workouts')) out.workouts = byDate(st(doc, 'fitness-workouts').sessions || []);
  if (kinds.includes('body')) out.body = byDate(st(doc, 'fitness-body').entries || []);
  if (kinds.includes('supplements')) out.supplements = byDate(st(doc, 'fitness-supplements').entries || []);
  return out;
}

function fitnessProfile(doc) {
  const body = st(doc, 'fitness-body');
  return {
    profile: body.profile || null,
    calorieAndProteinTargets: body.goalTargets || [],
    goals: st(doc, 'fitness-goals').goals || [],
    plan: st(doc, 'fitness-goals').plan || null,
    recipes: st(doc, 'fitness-recipes').recipes || [],
  };
}

function logFood(data, input) {
  const entry = compact({
    id: newId(),
    date: input.date,
    meal: input.meal,
    name: input.name.trim(),
    calories: Math.round(input.calories),
    protein: input.protein,
    carbs: input.carbs,
    fat: input.fat,
    grams: input.grams,
    category: input.category,
    note: input.note,
  });
  data['fitness-food'] ||= { state: { entries: [] }, version: 2 };
  const state = data['fitness-food'].state;
  state.entries = [...(state.entries || []), entry];
  return { added: entry };
}

function logBody(data, input) {
  if (input.weight === undefined && input.bodyFat === undefined && input.waist === undefined) {
    throw new InputError('give at least one of weight, bodyFat or waist');
  }
  data['fitness-body'] ||= { state: { entries: [], profile: {}, goalTargets: [] }, version: 2 };
  const state = data['fitness-body'].state;
  const entries = state.entries || [];
  // One measurement per day: a second log the same day fills in / corrects that day's entry.
  const existing = entries.find((e) => e.date === input.date);
  const fields = compact({ weight: input.weight, bodyFat: input.bodyFat, waist: input.waist, note: input.note });
  if (existing) {
    Object.assign(existing, fields);
    state.entries = entries;
    return { updated: existing };
  }
  const entry = { id: newId(), date: input.date, ...fields };
  state.entries = [...entries, entry];
  return { added: entry };
}

// ── Goals ──────────────────────────────────────────────────────────────────

function goalsRoadmap(doc) {
  const r = st(doc, 'goals-roadmap');
  return {
    note: 'Goal → sub-goals (nested through parentId) → tasks. A sub-goal\'s goalId is its root goal.',
    paths: r.paths || [],
    goals: r.goals || [],
    subGoals: r.subGoals || [],
    tasks: r.tasks || [],
    timeEntries: r.timeEntries || [],
  };
}

function goalsHabits(doc, { from, to } = {}) {
  const { habits = [], logs = {} } = st(doc, 'goals-habits');
  const days = Object.keys(logs)
    .filter((d) => inRange(d, from, to))
    .sort();
  const stats = new Map(habits.map((h) => [h.id, { success: 0, fail: 0 }]));
  const log = days.map((date) => {
    for (const [id, status] of Object.entries(logs[date])) {
      const s = stats.get(id);
      if (s && status in s) s[status]++;
    }
    return { date, ...logs[date] };
  });
  return {
    note: 'log: one row per day, habit id → "success" | "fail"; a habit missing from a day was not tracked.',
    habits: habits.map((h) => ({ ...h, ...stats.get(h.id) })),
    log,
  };
}

function setHabit(data, { date, habitId, status }) {
  const state = st(data, 'goals-habits');
  const habit = (state.habits || []).find((h) => h.id === habitId);
  if (!habit) throw new InputError(`unknown habitId "${habitId}" (goals_habits lists them)`);
  const logs = { ...(state.logs || {}) };
  const day = { ...(logs[date] || {}) };
  if (status === 'clear') delete day[habitId];
  else day[habitId] = status;
  if (Object.keys(day).length) logs[date] = day;
  else delete logs[date];
  data['goals-habits'].state = { ...state, logs };
  return { habit: habit.name, date, status };
}

function setTaskStatus(data, { taskId, status }, now = new Date()) {
  const state = st(data, 'goals-roadmap');
  const task = (state.tasks || []).find((t) => t.id === taskId);
  if (!task) throw new InputError(`unknown taskId "${taskId}" (goals_roadmap lists them)`);
  task.status = status;
  if (status === 'completed') task.completedAt = now.toISOString();
  else delete task.completedAt;
  return { task: task.title, status };
}

// ── Saúde, Events ─────────────────────────────────────────────────────────

/** Saúde's whole state minus what's no use to read (Gemini bookkeeping, file paths). */
function saudeView(state) {
  const data = state?.data || {};
  const { settings, ...rest } = data;
  return settings?.expiringWithinDays === undefined ? rest : { ...rest, expiringWithinDays: settings.expiringWithinDays };
}

function eventsView(events, myEvents, { from, to, savedOnly, includeDismissed } = {}) {
  const saved = (Array.isArray(myEvents) ? myEvents : []).filter((e) => includeDismissed || e.status !== 'dismissed');
  const pick = ({ image, imageUrl, illustration, raw, ...e }) => e;
  const found = savedOnly ? [] : (events?.events || []).filter((e) => { const date = e.startDate ?? e.date; return !date || inRange(String(date).slice(0, 10), from, to); });
  return {
    lastResearch: events?.lastResearch,
    saved: saved.map(pick),
    found: found.map(pick),
  };
}


module.exports = {
  InputError,
  inRange,
  page,
  financeNames,
  entryRow,
  financeReference,
  financeEntries,
  financeMonths,
  investmentReference,
  investmentTransactions,
  investmentIncome,
  investmentHistory,
  fitnessLog,
  fitnessProfile,
  logFood,
  logBody,
  FITNESS_KINDS,
  goalsRoadmap,
  goalsHabits,
  setHabit,
  setTaskStatus,
  saudeView,
  eventsView,
};
