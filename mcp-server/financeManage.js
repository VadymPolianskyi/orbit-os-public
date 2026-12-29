// Finança management beyond single entries: debts (the /debts overlay), recurring bills
// (SpendingTemplate, mirroring templateStore.updateTemplate + financialStore.syncTemplateEntries)
// and a read of the Impostos page (taxSelectors.ts). Amounts come in reais (or the debt's own
// currency) and are stored as integer minor units. Store versions are kept as they are.

const { InputError } = require('./lib');
const { templateMonthAmount } = require('./financeRules');
const C = require('./financeCards');
const FC = require('./financeForeignCards');

const st = (doc, key) => doc?.[key]?.state || {};
const cents = (n) => Math.round(Number(n) * 100);
const units = (c) => (Number.isFinite(c) ? Math.round(c) / 100 : undefined);
const compact = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== ''));
let counter = 0;
const newId = () => `${Date.now()}-${Math.random().toString(36).slice(2)}-mcp${counter++}`;
const ym = (y, m) => `${y}-${String(m).padStart(2, '0')}`;
const parseYm = (s) => s.split('-').slice(0, 2).map(Number);
const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();
const DEBT_COLORS = ['#f43f5e', '#f59e0b', '#8b5cf6', '#0ea5e9', '#10b981', '#ec4899'];

function slice(data, key, list, version) {
  data[key] ||= { state: { [list]: [] }, version };
  const s = data[key].state;
  s[list] ||= [];
  return s;
}
const debtsState = (data) => slice(data, 'finance-debts', 'debts', 1);
const templatesState = (data) => slice(data, 'finance-templates', 'templates', 2);
const entriesState = (data) => slice(data, 'finance-entries', 'entries', 2);

function checkCategory(data, categoryId, subcategoryId) {
  const cats = st(data, 'finance-categories');
  const category = (cats.categories || []).find((c) => c.id === categoryId);
  if (!category) throw new InputError(`unknown categoryId "${categoryId}" (finance_reference lists them)`);
  if (subcategoryId) {
    const sub = (cats.subcategories || []).find((s) => s.id === subcategoryId);
    if (!sub || sub.categoryId !== category.id) throw new InputError(`subcategory "${subcategoryId}" is not in ${category.name}`);
  }
}

// ── Debts ─────────────────────────────────────────────────────────────────

function debtView(x) {
  return compact({
    id: x.id,
    name: x.name,
    currency: x.currency || 'BRL',
    total: units(x.totalAmount),
    openingPaid: units(x.openingPaid),
    categoryId: x.categoryId,
    subcategoryId: x.subcategoryId,
    installmentPlanIds: x.installmentPlanIds?.length ? x.installmentPlanIds : undefined,
    comment: x.comment,
  });
}

function checkDebtSource(data, { categoryId, subcategoryId, installmentPlanIds }) {
  if (categoryId) checkCategory(data, categoryId, subcategoryId);
  else if (subcategoryId) throw new InputError('subcategoryId needs its categoryId');
  const plans = new Set((st(data, 'finance-installments').plans || []).map((p) => p.id));
  for (const id of installmentPlanIds || []) if (!plans.has(id)) throw new InputError(`no installment plan "${id}" (finance_plans lists them)`);
}

/** A debt is an overlay: its payments are the paid entries of its category / installment plans. */
function addDebt(data, { name, total, currency, categoryId, subcategoryId, installmentPlanIds, openingPaid, comment }) {
  if (!(total > 0)) throw new InputError('total must be more than zero');
  if (!categoryId && !installmentPlanIds?.length) throw new InputError('say where its payments come from: categoryId (and subcategoryId) or installmentPlanIds');
  checkDebtSource(data, { categoryId, subcategoryId, installmentPlanIds });
  const s = debtsState(data);
  const debt = compact({
    id: newId(),
    name: name.trim(),
    color: DEBT_COLORS[s.debts.length % DEBT_COLORS.length],
    totalAmount: cents(total),
    currency: currency && currency !== 'BRL' ? currency : undefined,
    categoryId,
    subcategoryId,
    installmentPlanIds: installmentPlanIds?.length ? installmentPlanIds : undefined,
    openingPaid: openingPaid ? cents(openingPaid) : undefined,
    comment: comment?.trim(),
  });
  s.debts.push(debt);
  return { added: debtView(debt) };
}

function updateDebt(data, { debtId, ...patch }) {
  const x = debtsState(data).debts.find((d) => d.id === debtId);
  if (!x) throw new InputError(`no debt with id "${debtId}" (finance_debts lists them)`);
  const next = { ...x };
  if (patch.name !== undefined) next.name = patch.name.trim();
  if (patch.total !== undefined) {
    if (!(patch.total > 0)) throw new InputError('total must be more than zero');
    next.totalAmount = cents(patch.total);
  }
  if (patch.currency !== undefined) next.currency = patch.currency === 'BRL' ? undefined : patch.currency;
  if (patch.openingPaid !== undefined) next.openingPaid = patch.openingPaid ? cents(patch.openingPaid) : undefined;
  if (patch.comment !== undefined) next.comment = patch.comment?.trim() || undefined;
  if (patch.categoryId !== undefined) {
    next.categoryId = patch.categoryId || undefined;
    if (!next.categoryId) next.subcategoryId = undefined;
  }
  if (patch.subcategoryId !== undefined) next.subcategoryId = patch.subcategoryId || undefined;
  if (patch.installmentPlanIds !== undefined) next.installmentPlanIds = patch.installmentPlanIds?.length ? patch.installmentPlanIds : undefined;
  if (!next.categoryId && !next.installmentPlanIds?.length) throw new InputError('a debt needs a categoryId or installmentPlanIds for its payments');
  checkDebtSource(data, next);
  Object.keys(x).forEach((k) => delete x[k]);
  Object.assign(x, compact(next));
  return { updated: debtView(x) };
}

/** Removes the overview only; the payments are budget entries and stay (debtStore.deleteDebt). */
function deleteDebt(data, { debtId }) {
  const s = debtsState(data);
  const x = s.debts.find((d) => d.id === debtId);
  if (!x) throw new InputError(`no debt with id "${debtId}"`);
  s.debts = s.debts.filter((d) => d !== x);
  return { deleted: debtView(x), note: 'Only the debt overview was removed; its payments stay in the budget.' };
}

// ── Recurring bills (templates) ───────────────────────────────────────────

function templateView(t) {
  return compact({
    id: t.id,
    name: t.name,
    categoryId: t.categoryId,
    subcategoryId: t.subcategoryId,
    amountBRL: units(t.plannedAmount),
    monthAmountsBRL: t.monthlyAmounts
      ? Object.fromEntries(Object.entries(t.monthlyAmounts).flatMap(([y, ms]) => Object.entries(ms).map(([m, c]) => [ym(y, m), units(c)])))
      : undefined,
    months: t.recurringMonths?.length ? t.recurringMonths : 'every month',
    years: t.recurringYears?.length ? t.recurringYears : 'every year',
    skipped: t.skippedMonths
      ? Object.entries(t.skippedMonths).flatMap(([y, ms]) => ms.map((m) => ym(y, m)))
      : undefined,
    dueDay: t.dueDayOfMonth,
    chargedToCardId: t.creditCardId,
    foreignCardId: t.paidFromWallet,
    paysCardId: t.paysCardId,
    perLesson: t.lessons ? true : undefined,
    currency: t.currency,
    nativeAmount: t.currency ? units(t.nativePlannedAmount) : undefined,
    comment: t.comment,
  });
}

const findTemplate = (data, id) => {
  const t = templatesState(data).templates.find((x) => x.id === id);
  if (!t) throw new InputError(`no recurring bill with id "${id}" (finance_plans lists them)`);
  return t;
};

function inMonths(t, y, m) {
  const months = t.recurringMonthsByYear?.[y] ?? t.recurringMonths;
  return (
    t.isRecurring &&
    (!months || months.length === 0 || months.includes(m)) &&
    (!t.recurringYears || t.recurringYears.length === 0 || t.recurringYears.includes(y)) &&
    !t.skippedMonths?.[y]?.includes(m)
  );
}

/**
 * Brings the template's unpaid entries from `fromKey` on in line with it (syncTemplateEntries,
 * but never a paid one or a past month: those are history) and drops unpaid ones whose month
 * is no longer billed. The app generates the missing months itself when they are opened.
 */
function syncFuture(data, t, fromKey) {
  const s = entriesState(data);
  let changed = 0;
  let removed = 0;
  s.entries = s.entries.filter((e) => {
    if (e.templateId !== t.id || e.isPaid || e.year * 12 + e.month < fromKey) return true;
    if (!inMonths(t, e.year, e.month)) {
      removed++;
      return false;
    }
    const credit = (e.advanceCredits || []).reduce((a, c) => a + c.amount, 0);
    Object.assign(e, {
      name: t.name,
      categoryId: t.categoryId,
      subcategoryId: t.subcategoryId,
      dueDayOfMonth: t.dueDayOfMonth,
      plannedAmount: Math.max(0, templateMonthAmount(t, e.year, e.month) - credit),
      nativePlannedAmount: t.currency ? t.nativePlannedAmount : undefined,
      creditCardId: t.creditCardId,
      paysCardId: t.paysCardId,
      paidFromWallet: e.actualAmount ? e.paidFromWallet : t.paidFromWallet,
      currency: e.nativePaidAmount !== undefined ? e.currency : t.currency,
    });
    for (const k of ['paidFromWallet', 'currency', 'creditCardId', 'paysCardId', 'subcategoryId', 'dueDayOfMonth', 'nativePlannedAmount']) if (e[k] === undefined) delete e[k];
    changed++;
    return true;
  });
  return { entriesUpdated: changed, entriesRemoved: removed };
}

/** The card in another currency a recurring payment is charged to, if one was given. */
function foreignCard(data, id, chargedToCardId, paysCardId) {
  if (!id) return undefined;
  if (chargedToCardId || paysCardId) throw new InputError('a payment is charged to one card: give foreignCardId alone');
  return FC.findCard(data, id);
}

function checkCards(data, chargedToCardId, paysCardId) {
  for (const id of [chargedToCardId, paysCardId]) if (id) C.findCard(data, id);
  if (chargedToCardId && paysCardId) throw new InputError('a bill is either charged to a card or pays a card\'s fatura, not both');
}

function addRecurring(data, { name, amountBRL, categoryId, subcategoryId, months, years, dueDay, comment, currency, nativeAmount, chargedToCardId, paysCardId, foreignCardId, firstEntryId }) {
  const card = foreignCard(data, foreignCardId, chargedToCardId, paysCardId);
  if (card && currency && currency !== card.currency) throw new InputError(`${card.name} is in ${card.currency}`);
  currency = card?.currency ?? currency;
  const first = firstEntryId && entriesState(data).entries.find((e) => e.id === firstEntryId);
  if (firstEntryId && (!first || first.templateId || first.installmentPlanId)) throw new InputError('firstEntryId must be an entry that does not repeat yet');
  checkCards(data, chargedToCardId, paysCardId);
  checkCategory(data, categoryId, subcategoryId);
  if (!(amountBRL > 0)) throw new InputError('amountBRL must be more than zero');
  if (currency && !(nativeAmount > 0)) throw new InputError(`a ${currency} bill needs nativeAmount, the ${currency} per month`);
  const t = compact({
    id: newId(),
    categoryId,
    subcategoryId,
    name: name.trim(),
    plannedAmount: cents(amountBRL),
    isRecurring: true,
    recurringMonths: months || [],
    recurringYears: years || [],
    dueDayOfMonth: dueDay,
    comment: comment?.trim(),
    creditCardId: chargedToCardId,
    paysCardId,
    paidFromWallet: card?.id,
    currency,
    nativePlannedAmount: currency ? cents(nativeAmount) : undefined,
  });
  t.recurringMonths = months || [];
  t.recurringYears = years || [];
  if (first) {
    first.templateId = t.id;
    // Opening an earlier month of the year must not create a bill there.
    if (first.month > 1) t.skippedMonths = { [first.year]: Array.from({ length: first.month - 1 }, (_, i) => i + 1) };
  }
  templatesState(data).templates.push(t);
  return { added: templateView(t), note: 'Finança creates each month\'s entry from it when that month is opened.' };
}

function updateRecurring(data, input, today) {
  const t = findTemplate(data, input.templateId);
  const [ty, tm] = parseYm(today);
  const nowKey = ty * 12 + tm;
  if (input.categoryId !== undefined || input.subcategoryId !== undefined) {
    const categoryId = input.categoryId ?? t.categoryId;
    const subcategoryId = input.subcategoryId === null ? undefined : input.subcategoryId ?? (input.categoryId ? undefined : t.subcategoryId);
    checkCategory(data, categoryId, subcategoryId);
    t.categoryId = categoryId;
    if (subcategoryId) t.subcategoryId = subcategoryId;
    else delete t.subcategoryId;
  }
  if (input.name !== undefined) t.name = input.name.trim();
  if (input.dueDay !== undefined) {
    if (input.dueDay === null) delete t.dueDayOfMonth;
    else t.dueDayOfMonth = input.dueDay;
  }
  if (input.comment !== undefined) {
    if (input.comment) t.comment = input.comment.trim();
    else delete t.comment;
  }
  if (input.chargedToCardId !== undefined || input.paysCardId !== undefined) {
    const card = input.chargedToCardId === undefined ? t.creditCardId : input.chargedToCardId;
    const pays = input.paysCardId === undefined ? t.paysCardId : input.paysCardId;
    checkCards(data, card, pays);
    for (const [k, v] of [['creditCardId', card], ['paysCardId', pays]]) {
      if (v) t[k] = v;
      else delete t[k];
    }
  }
  if (input.foreignCardId) {
    const card = foreignCard(data, input.foreignCardId, input.chargedToCardId, input.paysCardId ?? t.paysCardId);
    if (t.lessons) throw new InputError(`"${t.name}" is paid per lesson: it cannot be charged to ${card.name}`);
    if (t.currency && t.currency !== card.currency) throw new InputError(`"${t.name}" is in ${t.currency}, and ${card.name} is in ${card.currency}`);
    if (input.nativeAmount === undefined && !t.nativePlannedAmount) throw new InputError(`give nativeAmount, the ${card.currency} charged per month`);
    Object.assign(t, { paidFromWallet: card.id, currency: card.currency });
    delete t.creditCardId;
  } else if (input.foreignCardId === null && t.paidFromWallet) {
    for (const k of ['paidFromWallet', 'currency', 'nativePlannedAmount']) delete t[k]; // in reais from the account again
  } else if (input.chargedToCardId && t.paidFromWallet) throw new InputError(`"${t.name}" is charged to a card in another currency: clear foreignCardId first`);
  if (input.months) t.recurringMonths = [...input.months].sort((a, b) => a - b);
  if (input.months) delete t.recurringMonthsByYear;
  if (input.years) t.recurringYears = [...input.years].sort();
  if (input.nativeAmount !== undefined) {
    if (!t.currency) throw new InputError(`"${t.name}" is in reais; nativeAmount is only for a bill in another currency`);
    t.nativePlannedAmount = cents(input.nativeAmount);
  }
  if (input.amountBRL !== undefined && t.lessons) throw new InputError(`"${t.name}" is paid per lesson: change it with finance_set_lessons`);
  let fromKey = nowKey;
  if (input.amountBRL !== undefined) {
    if (!(input.amountBRL > 0)) throw new InputError('amountBRL must be more than zero');
    const c = cents(input.amountBRL);
    if (input.amountMonths?.length) {
      // Only these months.
      t.monthlyAmounts ||= {};
      for (const s of input.amountMonths) {
        const [y, m] = parseYm(s);
        (t.monthlyAmounts[y] ||= {})[m] = c;
        fromKey = Math.min(fromKey, y * 12 + m);
      }
    } else {
      // From `amountFrom` (default this month) on. Months before it keep what they were:
      // their entries are history, and the default amount changes only for what is to come.
      const [fy, fm] = parseYm(input.amountFrom || today);
      fromKey = fy * 12 + fm;
      const old = t.plannedAmount;
      for (const e of entriesState(data).entries) {
        if (e.templateId !== t.id || e.year * 12 + e.month >= fromKey) continue;
        if (t.monthlyAmounts?.[e.year]?.[e.month] === undefined) ((t.monthlyAmounts ||= {})[e.year] ||= {})[e.month] = old;
      }
      for (const [y, ms] of Object.entries(t.monthlyAmounts || {})) {
        for (const m of Object.keys(ms)) if (Number(y) * 12 + Number(m) >= fromKey) delete ms[m];
        if (!Object.keys(ms).length) delete t.monthlyAmounts[y];
      }
      if (t.monthlyAmounts && !Object.keys(t.monthlyAmounts).length) delete t.monthlyAmounts;
      t.plannedAmount = c;
    }
  }
  for (const s of input.skipMonths || []) {
    const [y, m] = parseYm(s);
    const list = ((t.skippedMonths ||= {})[y] ||= []);
    if (!list.includes(m)) list.push(m), list.sort((a, b) => a - b);
    fromKey = Math.min(fromKey, y * 12 + m);
  }
  for (const s of input.unskipMonths || []) {
    const [y, m] = parseYm(s);
    if (t.skippedMonths?.[y]) {
      t.skippedMonths[y] = t.skippedMonths[y].filter((x) => x !== m);
      if (!t.skippedMonths[y].length) delete t.skippedMonths[y];
    }
  }
  const synced = syncFuture(data, t, Math.min(fromKey, nowKey));
  C.followFaturas(data, { year: ty, month: tm });
  return { updated: templateView(t), ...synced, note: 'Paid entries and months before the change keep their amounts.' };
}

// ── Taxes (Impostos page) ──────────────────────────────────────────────────

/**
 * The DAS (Simples Nacional, "Receita Federal" under Impostos) per income month of `year`:
 * the guia for a month's income is paid the following month (taxSelectors.incomeMonthFor).
 * Plus every other entry of the Impostos category that year.
 */
function financeTaxes(doc, { year }) {
  const cats = st(doc, 'finance-categories').categories || [];
  const impostos = cats.find((c) => norm(c.name) === 'impostos');
  const { entries = [], monthConfigs = [] } = st(doc, 'finance-entries');
  const income = (y, m) => {
    const c = monthConfigs.find((x) => x.year === y && x.month === m);
    return { actual: c?.actualSalary, planned: c?.plannedSalary };
  };
  const inCat = impostos ? entries.filter((e) => e.categoryId === impostos.id) : [];
  const das = inCat.filter((e) => norm(e.name) === 'receita federal');
  const months = [];
  for (let m = 1; m <= 12; m++) {
    const pay = m === 12 ? { y: year + 1, m: 1 } : { y: year, m: m + 1 };
    const e = das.find((x) => x.year === pay.y && x.month === pay.m);
    const inc = income(year, m);
    const base = inc.actual ?? inc.planned;
    const amount = e ? (e.isPaid ? e.actualAmount ?? e.plannedAmount : e.plannedAmount) : undefined;
    months.push(
      compact({
        incomeMonth: ym(year, m),
        paidIn: ym(pay.y, pay.m),
        incomeBRL: units(base),
        incomeIsActual: inc.actual !== undefined ? true : base !== undefined ? false : undefined,
        dasBRL: units(amount),
        status: !e ? 'none' : e.isPaid ? 'paid' : e.isTaxPrediction && e.plannedAmount === e.predictedAmount ? 'forecast' : 'planned',
        paidDate: e?.paidDate,
        effectiveRatePct: amount && base ? Math.round((amount / base) * 10000) / 100 : undefined,
        entryId: e?.id,
      })
    );
  }
  const sum = (xs, f) => units(xs.reduce((a, x) => a + (f(x) || 0), 0));
  const other = inCat
    .filter((e) => e.year === year && norm(e.name) !== 'receita federal')
    .map((e) => compact({ id: e.id, month: ym(e.year, e.month), name: e.name, plannedBRL: units(e.plannedAmount), paidBRL: units(e.actualAmount), paid: !!e.isPaid }));
  return {
    note:
      'Simples Nacional (DAS, the "Receita Federal" guia) on the household\'s freelance income: the guia for a month\'s income is paid the next month. ' +
      'status forecast = Finança\'s prediction (rate learned from paid guias, never below the last paid rate); planned = a number typed by hand; paid = real. ' +
      'Other Impostos entries (IPVA, IPTU, IR…) are listed apart. For Brazilian tax rules use tax_reference; for live rates market_rates.',
    year,
    das: months,
    totals: {
      incomeBRL: sum(months, (x) => cents(x.incomeBRL || 0)),
      dasPaidBRL: sum(months.filter((x) => x.status === 'paid'), (x) => cents(x.dasBRL || 0)),
      dasStillToPayBRL: sum(months.filter((x) => x.status !== 'paid'), (x) => cents(x.dasBRL || 0)),
    },
    otherTaxes: other,
  };
}

module.exports = { addDebt, updateDebt, deleteDebt, addRecurring, updateRecurring, financeTaxes, templateView };
