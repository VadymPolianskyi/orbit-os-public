// Plano por categoria: how much to spend at most per category / subcategory, and how a month
// keeps to it. A port of finance-tracker's selectors/categoryPlan.ts (keep in step); limits
// live in finance-categories.state.categoryLimits, amounts in centavos.

const { InputError, st, cents, reais, compact, sum, slice, parseYm, ymKey, ymIndex, fromIndex, checkCategory } = require('./lib');
const { cancelledByRefunds, itemisedFaturas, templateMonthAmount, walletRemainders } = require('./financeRules');
const { categorySpend, entryKind, purchasePlanIds, templateBilledMonths } = require('./financeInsights');
const { restoRows } = require('./financeMonth');
const { ensureWalletCategory, walletPeople } = require('./financeCards');
const { shoppingView } = require('./financeLists');

const NEAR = 0.85;
const AVERAGE_MONTHS = 3;

// ── Limits ────────────────────────────────────────────────────────────────

const limitsState = (data) => slice(data, 'finance-categories', { categories: [], subcategories: [], categoryLimits: [] }, 3);
const same = (l, categoryId, subcategoryId) => l.categoryId === categoryId && (l.subcategoryId || undefined) === (subcategoryId || undefined);
const limitId = (c) => `limit-${c.onlyMonth ? 'only' : 'from'}-${c.month}-${c.categoryId}${c.subcategoryId ? `-${c.subcategoryId}` : ''}`;

/** The row in force in `month`: that month's own one, else the latest that started by then. */
function limitFor(limits, categoryId, subcategoryId, month) {
  let standing;
  for (const l of limits) {
    if (!same(l, categoryId, subcategoryId)) continue;
    if (l.onlyMonth) {
      if (l.from === month) return l;
    } else if (l.from <= month && (!standing || l.from > standing.from)) standing = l;
  }
  return standing;
}

const nextChange = (limits, categoryId, subcategoryId, month) =>
  limits.filter((l) => !l.onlyMonth && l.from > month && same(l, categoryId, subcategoryId)).sort((a, b) => a.from.localeCompare(b.from))[0];

function withLimit(limits, change) {
  const { categoryId, subcategoryId, month, amount, onlyMonth, note } = change;
  const rest = limits.filter((l) => !(same(l, categoryId, subcategoryId) && l.from === month && (!onlyMonth || l.onlyMonth)));
  if (amount === null && (limitFor(rest, categoryId, subcategoryId, month)?.amount ?? null) === null) return rest;
  return [...rest, compactRow({ id: limitId(change), categoryId, subcategoryId, from: month, onlyMonth: onlyMonth || undefined, note: note?.trim() || undefined, amount })];
}
const compactRow = ({ amount, ...row }) => ({ ...compact(row), amount }); // amount null means "no limit": keep it

// ── A month against its limits ────────────────────────────────────────────

/** The month's entries, plus the recurring bills the app adds only when someone opens the month there. */
function withRecurring(doc, months, today) {
  const entries = st(doc, 'finance-entries').entries || [];
  const extra = [];
  for (const { year, month } of months) {
    if (ymIndex(year, month) < ymIndex(today.year, today.month)) continue;
    const have = new Set(entries.filter((e) => e.year === year && e.month === month).map((e) => e.templateId));
    for (const t of st(doc, 'finance-templates').templates || []) {
      if (!t.isRecurring || have.has(t.id) || !templateBilledMonths(t, year).includes(month)) continue;
      const { categoryId, subcategoryId, name, creditCardId, linkedCreditCardId, paysCardId, paidFromWallet } = t;
      extra.push({ id: `soon-${t.id}-${year}-${month}`, year, month, templateId: t.id, categoryId, subcategoryId, name, creditCardId, linkedCreditCardId, paysCardId, paidFromWallet, dueDayOfMonth: t.dueDayOfMonth, plannedAmount: templateMonthAmount(t, year, month), isPaid: false });
    }
  }
  return [...entries, ...extra];
}

const keyOf = (categoryId, subcategoryId) => (subcategoryId ? `${categoryId}/${subcategoryId}` : categoryId);

/** Reads any month: `spent` and `toPay` (planned, not paid) per category and category/subcategory. */
function usageReader(doc, entries, today) {
  const cards = st(doc, 'finance-credit-cards').cards || [];
  const plans = purchasePlanIds(entries);
  const walletLeft = walletRemainders(entries);
  const itemised = itemisedFaturas(entries, cards);
  const cancelled = cancelledByRefunds(entries, cards);
  return ({ year, month }) => {
    const out = new Map();
    const bills = [];
    for (const e of entries) {
      if (e.year !== year || e.month !== month) continue;
      const kind = entryKind(e, plans);
      const spent = categorySpend(e, kind, today, walletLeft, itemised, cancelled);
      const planned = e.isPaid || !['planejado', 'cartao', 'parcela'].includes(kind) ? 0 : Math.max(0, (e.plannedAmount || 0) - (itemised.get(e.id) ?? 0) - (cancelled.get(e.id) ?? 0));
      const toPay = Math.max(0, planned - Math.max(0, spent));
      if (!spent && !toPay) continue;
      if (toPay) bills.push({ e, toPay });
      for (const k of new Set([keyOf(e.categoryId), keyOf(e.categoryId, e.subcategoryId)])) {
        const u = out.get(k) || { spent: 0, toPay: 0 };
        out.set(k, { spent: u.spent + spent, toPay: u.toPay + toPay });
      }
    }
    return { out, bills };
  };
}

const PLAN_NOTE =
  'limitBRL = the most the household wants to spend there in the month (Finança → Plano por categoria); it repeats every month until changed, unless onlyThisMonth. ' +
  'leftBRL = limit − spent − plannedStillToPayBRL (bills and purchases already on the board, recurring ones included); negative = over the plan. ' +
  'Spending counts by what it was FOR: a card purchase in its own category, one parcela per month when in installments, so card bills never count twice. ' +
  'averageBRL = monthly average really spent over the last finished months. shoppingListBRL = open items of the shopping list in that category: NOT counted yet, leftAfterShoppingBRL is what buying them would leave. ' +
  'A subcategory\'s limit sits inside its category\'s; both are checked. ifAllUsedBRL = what the month costs if every limit is used up, plus everything without a limit; incomeAfterPlansBRL = expected income − that − planned savings.';

function planView(doc, { month }, today) {
  const at = parseYm(month);
  const limits = st(doc, 'finance-categories').categoryLimits || [];
  const { categories = [], subcategories = [] } = st(doc, 'finance-categories');
  const entries = withRecurring(doc, [at], today);
  const read = usageReader(doc, entries, today);
  const { out: usage, bills } = read(at);
  const index = ymIndex(at.year, at.month);
  const current = ymIndex(today.year, today.month);
  const last = Math.min(index, current);
  const past = Array.from({ length: AVERAGE_MONTHS }, (_, i) => fromIndex(last - 1 - i))
    .filter((m) => entries.some((e) => e.year === m.year && e.month === m.month))
    .map((m) => read(m).out);
  const shopping = index < current ? null : shoppingView(doc, { status: 'open' });

  const line = (categoryId, subcategoryId) => {
    const k = keyOf(categoryId, subcategoryId);
    const u = usage.get(k) || { spent: 0, toPay: 0 };
    const row = limitFor(limits, categoryId, subcategoryId, month);
    const limit = row?.amount ?? undefined;
    const used = u.spent + u.toPay;
    const next = row?.onlyMonth ? undefined : nextChange(limits, categoryId, subcategoryId, month);
    const wanted = (shopping?.items || []).filter((i) => i.categoryId === categoryId && (!subcategoryId || i.subcategoryId === subcategoryId));
    const wantedCents = sum(wanted, (i) => cents(i.estimateBRL || 0));
    const average = past.length ? Math.round(sum(past, (m) => m.get(k)?.spent) / past.length) : 0;
    return {
      limit,
      used,
      average,
      view: compact({
        limitBRL: reais(limit),
        onlyThisMonth: limit === undefined ? undefined : row.onlyMonth,
        limitNote: limit === undefined ? undefined : row.note,
        limitChanges: next ? compact({ from: next.from, limitBRL: reais(next.amount ?? undefined), removed: next.amount === null || undefined }) : undefined,
        spentBRL: reais(u.spent),
        plannedStillToPayBRL: reais(u.toPay),
        leftBRL: limit === undefined ? undefined : reais(limit - used),
        status: limit === undefined ? 'no plan' : used > limit ? 'over' : limit > 0 && used >= limit * NEAR ? 'nearly used' : 'ok',
        averageBRL: average ? reais(average) : undefined,
        shoppingListBRL: wanted.length ? reais(wantedCents) : undefined,
        leftAfterShoppingBRL: wanted.length && limit !== undefined ? reais(limit - used - wantedCents) : undefined,
      }),
    };
  };

  const total = { limit: 0, used: 0, outside: 0, ifAllUsed: 0 };
  const rows = [];
  for (const c of categories) {
    const own = line(c.id);
    const subs = subcategories.filter((s) => s.categoryId === c.id).map((s) => ({ s, ...line(c.id, s.id) }));
    const limited = own.limit !== undefined ? [own] : subs.filter((x) => x.limit !== undefined);
    const used = sum(limited, (l) => l.used);
    total.limit += sum(limited, (l) => l.limit);
    total.used += used;
    total.outside += own.used - used;
    total.ifAllUsed += sum(limited, (l) => Math.max(l.limit, l.used)) + own.used - used;
    const subsLimit = sum(subs, (x) => x.limit);
    const shownSubs = subs.filter((x) => x.limit !== undefined || x.used || x.average || x.view.shoppingListBRL !== undefined);
    if (own.limit === undefined && !own.used && !own.average && own.view.shoppingListBRL === undefined && !shownSubs.length) continue;
    rows.push(
      compact({
        categoryId: c.id,
        category: c.name,
        ...own.view,
        warning: own.limit !== undefined && subsLimit > own.limit ? `the subcategories' limits add up to ${reais(subsLimit)}, more than the category's` : undefined,
        plannedItems: bills.filter((b) => b.e.categoryId === c.id).map(({ e, toPay }) => compact({ name: e.name, subcategoryId: e.subcategoryId, amountBRL: reais(toPay), dueDay: e.dueDayOfMonth })),
        subcategories: shownSubs.length ? shownSubs.map((x) => ({ subcategoryId: x.s.id, subcategory: x.s.name, ...x.view })) : undefined,
      })
    );
  }
  const known = new Set(categories.map((c) => c.id));
  for (const [k, u] of usage) {
    if (k.includes('/') || known.has(k)) continue;
    total.outside += u.spent + u.toPay;
    total.ifAllUsed += u.spent + u.toPay;
  }

  const resto = restoRows(doc, [month], today).get(month);
  const running = index >= current;
  const expected = resto.receivedSalaryBRL === undefined ? resto.plannedSalaryBRL : resto.receivedSalaryBRL + (resto.salaryStillExpectedBRL || 0);
  return compact({
    note: PLAN_NOTE,
    month,
    status: index < current ? 'over' : index === current ? 'current' : 'future',
    expectedIncomeBRL: expected,
    plannedSavingsBRL: resto.plannedSavingsBRL,
    totals: compact({
      limitsBRL: reais(total.limit),
      usedOfLimitsBRL: reais(total.used),
      leftOfLimitsBRL: reais(total.limit - total.used),
      withoutLimitBRL: reais(total.outside),
      ifAllUsedBRL: reais(total.ifAllUsed),
      incomeAfterPlansBRL: expected ? reais(cents(expected) - total.ifAllUsed - cents(resto.plannedSavingsBRL || 0)) : undefined,
    }),
    categories: rows.sort((a, b) => Number(b.limitBRL !== undefined) - Number(a.limitBRL !== undefined) || (b.spentBRL + b.plannedStillToPayBRL) - (a.spentBRL + a.plannedStillToPayBRL)),
    shoppingList: running ? { openTotalBRL: shopping.openTotalBRL, items: shopping.items } : undefined,
  });
}

/** Sets or ends (limitBRL null) several limits of a month at once. */
function setLimits(data, { month, onlyThisMonth, limits }, today, people) {
  if (month < ymKey(today.year, today.month)) throw new InputError(`${month} is over: plan this month or a later one`);
  const seen = new Set();
  const s = limitsState(data);
  for (const l of limits) {
    // A wallet can be planned before any money is sent to it.
    const who = walletPeople(people).find((p) => l.categoryId === `cat-wallet-${p}`);
    if (who) ensureWalletCategory(data, people, who);
    checkCategory(data, l.categoryId, l.subcategoryId);
    const k = keyOf(l.categoryId, l.subcategoryId);
    if (seen.has(k)) throw new InputError(`"${k}" is there twice`);
    seen.add(k);
    s.categoryLimits = withLimit(s.categoryLimits, {
      categoryId: l.categoryId,
      subcategoryId: l.subcategoryId || undefined,
      month,
      onlyMonth: !!onlyThisMonth,
      amount: l.limitBRL === null ? null : cents(l.limitBRL),
      // Not mentioned: keep what was written before.
      note: l.note === undefined ? limitFor(s.categoryLimits, l.categoryId, l.subcategoryId, month)?.note : l.note ?? undefined,
    });
  }
  const touched = new Set(limits.map((l) => l.categoryId));
  const { categories, totals, expectedIncomeBRL } = planView(data, { month }, today);
  return { month, appliesTo: onlyThisMonth ? `${month} only` : `${month} on, until changed`, totals, expectedIncomeBRL, categories: categories.filter((c) => touched.has(c.categoryId)) };
}

/** What is left of the limits an entry falls under, to say it right after logging or planning it. */
function planAfter(data, { month, categoryId, subcategoryId }, today) {
  const limits = st(data, 'finance-categories').categoryLimits || [];
  const targets = [...(subcategoryId ? [subcategoryId] : []), undefined].filter((sub) => limitFor(limits, categoryId, sub, month)?.amount != null);
  if (!targets.length) return undefined;
  const at = parseYm(month);
  const { out } = usageReader(data, withRecurring(data, [at], today), today)(at);
  const { categories = [], subcategories = [] } = st(data, 'finance-categories');
  return targets.map((sub) => {
    const u = out.get(keyOf(categoryId, sub)) || { spent: 0, toPay: 0 };
    const { amount } = limitFor(limits, categoryId, sub, month);
    const left = amount - u.spent - u.toPay;
    return compact({ month, name: (sub ? subcategories.find((s) => s.id === sub) : categories.find((c) => c.id === categoryId))?.name, limitBRL: reais(amount), leftBRL: reais(left), overPlan: left < 0 || undefined });
  });
}

/** The same for a spending just logged: in parcelas nothing counts today, the first one does, in its fatura's month. */
const planAfterSpending = (data, { date, installments, firstFatura, categoryId, subcategoryId }, today) =>
  planAfter(data, { month: installments > 1 && firstFatura ? firstFatura : date.slice(0, 7), categoryId, subcategoryId }, today);

module.exports = { planView, setLimits, planAfter, planAfterSpending, limitFor, withLimit };
