// Finança read models that explain the budget the way the app does: debts (with
// progress and the payment schedule), plan vs actual per category, and the
// recurring / installment commitments. Ports of finance-tracker's own selectors
// (`debtSelectors.ts`, `recurringDebtSelectors.ts`, `categorySpend.ts`): the suite
// shares no code, so keep these in step when those change.
//
// `today` is { year, month } in the household's timezone.

const { cancelledByRefunds, itemisedFaturas, templateMonthAmount, walletRemainders } = require('./financeRules');

const st = (doc, key) => doc?.[key]?.state || {};
const reais = (centavos) => (Number.isFinite(centavos) ? Math.round(centavos) / 100 : undefined);
const units = reais; // minor units of any currency → units
const ym = (year, month) => `${year}-${String(month).padStart(2, '0')}`;
const compact = (obj) => Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined && v !== null && v !== ''));
const round = (n, d = 2) => (Number.isFinite(n) ? Math.round(n * 10 ** d) / 10 ** d : n);

function addMonths(key, n) {
  const [y, m] = key.split('-').map(Number);
  const i = y * 12 + (m - 1) + n;
  return ym(Math.floor(i / 12), (i % 12) + 1);
}

function names(doc) {
  const { categories = [], subcategories = [] } = st(doc, 'finance-categories');
  return {
    categories,
    category: new Map(categories.map((c) => [c.id, c.name])),
    subcategory: new Map(subcategories.map((s) => [s.id, s.name])),
    card: new Map((st(doc, 'finance-credit-cards').cards || []).map((c) => [c.id, c.name])),
  };
}

const paidAmount = (e) => e.actualAmount ?? e.plannedAmount ?? 0;
/** Real money out so far for an entry: a partial payment counts what was paid. */
const paidSoFar = (e) => (e.isPaid ? paidAmount(e) : e.actualAmount ?? 0);

// ── Templates ──────────────────────────────────────────────────────────────

const ALL_MONTHS = Array.from({ length: 12 }, (_, i) => i + 1);

function templateBilledMonths(t, year) {
  if ((t.recurringYears || []).length > 0 && !t.recurringYears.includes(year)) return [];
  const months = t.recurringMonthsByYear?.[year] ?? t.recurringMonths ?? [];
  const active = months.length === 0 ? ALL_MONTHS : months;
  const skipped = t.skippedMonths?.[year] ?? [];
  return active.filter((m) => !skipped.includes(m));
}


/**
 * A template's month-by-month plan for `year`: the generated entry when the month
 * has one (it may have been edited or paid), the template's own amount otherwise.
 * A zero-amount month is a pause, not a bill, and is left out.
 */
function templateSchedule(t, year, entries) {
  const own = entries.filter((e) => e.templateId === t.id && e.year === year);
  const rows = [];
  for (const m of templateBilledMonths(t, year)) {
    const e = own.find((x) => x.month === m);
    const planned = e ? e.plannedAmount : templateMonthAmount(t, year, m);
    if (!planned && !(e && paidSoFar(e))) continue;
    rows.push(
      compact({
        month: ym(year, m),
        plannedBRL: reais(planned),
        paidBRL: e ? reais(paidSoFar(e)) : undefined,
        paid: e ? !!e.isPaid : false,
        paidDate: e?.paidDate,
        nativePlanned: t.currency ? units(e?.nativePlannedAmount ?? t.nativePlannedAmount) : undefined,
        nativePaid: t.currency && e?.nativePaidAmount !== undefined ? units(e.nativePaidAmount) : undefined,
        onBoardYet: !!e,
      })
    );
  }
  return rows;
}

// ── Debts ──────────────────────────────────────────────────────────────────

const isDebtCategory = (c) => c.id === 'cat-dividas' || /d[ií]vida/i.test(c.name || '');

/** Paid entries that pay this debt down, deduped (finance-tracker debtPaymentEntries). */
function debtPaymentEntries(debt, entries) {
  const planIds = new Set(debt.installmentPlanIds || []);
  const byId = new Map();
  for (const e of entries) {
    if (!e.isPaid) continue;
    const fromPlan = !!e.installmentPlanId && planIds.has(e.installmentPlanId);
    const fromCategory =
      !e.creditCardId && !!debt.categoryId && e.categoryId === debt.categoryId && (!debt.subcategoryId || e.subcategoryId === debt.subcategoryId);
    if (fromPlan || fromCategory) byId.set(e.id, e);
  }
  return [...byId.values()];
}

/** Reais per unit of the debt's currency, from what was actually paid (no live quote here). */
function debtRateToBRL(debt, entries) {
  if (!debt.currency) return 1;
  let brl = 0;
  let native = 0;
  for (const e of debtPaymentEntries(debt, entries)) {
    if (e.currency === debt.currency && e.nativePaidAmount) {
      brl += paidAmount(e);
      native += e.nativePaidAmount;
    }
  }
  return native > 0 ? brl / native : 0;
}

const PAYMENT_WINDOW_MONTHS = 6;

function debtView(debt, doc, today) {
  const n = names(doc);
  const entries = st(doc, 'finance-entries').entries || [];
  const templates = st(doc, 'finance-templates').templates || [];
  const plans = st(doc, 'finance-installments').plans || [];
  const cur = debt.currency || 'BRL';
  const foreign = !!debt.currency;
  const rate = debtRateToBRL(debt, entries);
  const hasNative = (e, native) => e.currency === debt.currency && native !== undefined;
  const inDebtUnit = (e, native, brl) => {
    if (!foreign) return brl;
    if (hasNative(e, native)) return native;
    return rate > 0 ? Math.round(brl / rate) : 0;
  };
  const current = ym(today.year, today.month);

  const payments = debtPaymentEntries(debt, entries).sort(
    (a, b) => ym(a.year, a.month).localeCompare(ym(b.year, b.month)) || (a.paidDate || '').localeCompare(b.paidDate || '')
  );
  const amountOf = (e) => inDebtUnit(e, e.nativePaidAmount, paidAmount(e));
  const paid = (debt.openingPaid || 0) + payments.reduce((s, e) => s + amountOf(e), 0);
  const total = debt.totalAmount || 0;
  const remaining = Math.max(0, total - paid);
  const settled = total > 0 && paid >= total;

  const windowStart = addMonths(current, -(PAYMENT_WINDOW_MONTHS - 1));
  const windowTotal = payments
    .filter((e) => {
      const k = ym(e.year, e.month);
      return k >= windowStart && k <= current;
    })
    .reduce((s, e) => s + amountOf(e), 0);
  const avgMonthly = Math.round(windowTotal / PAYMENT_WINDOW_MONTHS);

  // What is planned to pay it from here on: unpaid entries already on the board, and
  // the months of its templates that have no entry yet (generated when the month opens).
  const sourceTemplates = templates.filter(
    (t) => debt.categoryId && t.categoryId === debt.categoryId && (!debt.subcategoryId || t.subcategoryId === debt.subcategoryId) && !t.creditCardId
  );
  const planIds = new Set(debt.installmentPlanIds || []);
  const upcoming = [];
  const seen = new Set();
  for (const e of entries) {
    if (e.isPaid) continue;
    const k = ym(e.year, e.month);
    const fromPlan = !!e.installmentPlanId && planIds.has(e.installmentPlanId);
    const fromCategory =
      !e.creditCardId && !!debt.categoryId && e.categoryId === debt.categoryId && (!debt.subcategoryId || e.subcategoryId === debt.subcategoryId);
    if (!fromPlan && !fromCategory) continue;
    if (k < current && !fromPlan) {
      // An unpaid row left in a past month is not a plan any more; reported separately.
      continue;
    }
    if (e.templateId) seen.add(`${e.templateId}:${k}`);
    upcoming.push({ month: k, name: e.name, plannedBRL: e.plannedAmount, native: hasNative(e, e.nativePlannedAmount) ? e.nativePlannedAmount : undefined, onBoardYet: true, alreadyPaidBRL: e.actualAmount || 0, e });
  }
  for (const t of sourceTemplates) {
    for (let y = today.year; y <= today.year + 5; y++) {
      for (const m of templateBilledMonths(t, y)) {
        const k = ym(y, m);
        if (k < current || seen.has(`${t.id}:${k}`)) continue;
        if (entries.some((e) => e.templateId === t.id && e.year === y && e.month === m)) continue; // paid already
        const amount = templateMonthAmount(t, y, m);
        if (!amount) continue;
        // Open-ended templates (no recurringYears) would run forever: only project them
        // until the debt is covered.
        upcoming.push({ month: k, name: t.name, plannedBRL: amount, native: t.currency === debt.currency ? t.nativePlannedAmount : undefined, onBoardYet: false, alreadyPaidBRL: 0, t });
      }
    }
  }
  upcoming.sort((a, b) => a.month.localeCompare(b.month));
  let left = remaining;
  const schedule = [];
  for (const u of upcoming) {
    if (left <= 0) break;
    const owedBRL = Math.max(0, u.plannedBRL - u.alreadyPaidBRL);
    const inUnit = u.native !== undefined ? u.native : foreign ? (rate > 0 ? Math.round(owedBRL / rate) : 0) : owedBRL;
    left -= inUnit;
    schedule.push(
      compact({
        month: u.month,
        name: u.name,
        plannedBRL: reais(owedBRL),
        [`planned${cur}`]: foreign ? units(inUnit) : undefined,
        estimatedConversion: foreign && u.native === undefined ? true : undefined,
        onBoardYet: u.onBoardYet,
      })
    );
  }
  const scheduledTotal = remaining - Math.max(0, left);
  const lastScheduled = schedule.length ? schedule[schedule.length - 1].month : null;
  let payoffMonth = null;
  let payoffBasis = null;
  if (!settled && remaining > 0) {
    if (lastScheduled && left <= 0) {
      payoffMonth = lastScheduled;
      payoffBasis = 'planned payments';
    } else if (avgMonthly > 0) {
      payoffMonth = addMonths(current, Math.ceil(remaining / avgMonthly));
      payoffBasis = 'pace of the last 6 months (no plan covers it all)';
    }
  }

  const staleUnpaid = entries.filter(
    (e) =>
      !e.isPaid &&
      !e.actualAmount &&
      !e.creditCardId &&
      debt.categoryId &&
      e.categoryId === debt.categoryId &&
      (!debt.subcategoryId || e.subcategoryId === debt.subcategoryId) &&
      ym(e.year, e.month) < current
  );

  const u = (x) => (foreign ? units(x) : reais(x));
  const brl = (x) => (foreign ? (rate > 0 ? round((x * rate) / 100) : undefined) : reais(x));
  return compact({
    id: debt.id,
    name: debt.name,
    currency: cur,
    comment: debt.comment,
    paidFrom: compact({
      category: debt.categoryId ? n.category.get(debt.categoryId) || debt.categoryId : undefined,
      subcategory: debt.subcategoryId ? n.subcategory.get(debt.subcategoryId) || debt.subcategoryId : undefined,
      installmentPlans: (debt.installmentPlanIds || []).map((id) => plans.find((p) => p.id === id)?.name || id),
    }),
    [`total${cur}`]: u(total),
    [`paid${cur}`]: u(paid),
    [`remaining${cur}`]: u(remaining),
    [`openingPaid${cur}`]: debt.openingPaid ? u(debt.openingPaid) : undefined,
    percentPaid: total > 0 ? Math.round((paid / total) * 100) : 0,
    settled,
    [`averageMonthlyPaymentLast6Months${cur}`]: u(avgMonthly),
    rateBRLPer1: foreign ? round(rate, 4) : undefined,
    remainingBRLAtThatRate: foreign ? brl(remaining) : undefined,
    [`plannedFromNow${cur}`]: u(scheduledTotal),
    [`notYetPlanned${cur}`]: left > 0 ? u(left) : 0,
    expectedPayoffMonth: payoffMonth,
    payoffBasis,
    plannedPayments: schedule,
    payments: payments.map((e) =>
      compact({
        month: ym(e.year, e.month),
        paidDate: e.paidDate,
        name: e.name,
        paidBRL: reais(paidAmount(e)),
        [`paid${cur}`]: foreign ? units(amountOf(e)) : undefined,
        estimatedConversion: foreign && !hasNative(e, e.nativePaidAmount) ? true : undefined,
        entryId: e.id,
      })
    ),
    unpaidRowsInPastMonths: staleUnpaid.length
      ? staleUnpaid.map((e) => compact({ month: ym(e.year, e.month), name: e.name, plannedBRL: reais(e.plannedAmount), entryId: e.id }))
      : undefined,
  });
}

/** Every tracked debt, plus the recurring payments of the Dívidas category and running installment plans. */
function financeDebts(doc, today) {
  const n = names(doc);
  const entries = st(doc, 'finance-entries').entries || [];
  const debts = (st(doc, 'finance-debts').debts || []).map((d) => debtView(d, doc, today));
  const debtCats = new Set(n.categories.filter(isDebtCategory).map((c) => c.id));
  const templates = (st(doc, 'finance-templates').templates || []).filter((t) => debtCats.has(t.categoryId));
  const recurring = templates.map((t) => {
    const thisYear = templateSchedule(t, today.year, entries);
    const nextYear = templateSchedule(t, today.year + 1, entries);
    const sum = (rows, f) => round(rows.reduce((s, r) => s + (r[f] || 0), 0));
    return compact({
      templateId: t.id,
      name: t.name,
      subcategory: t.subcategoryId ? n.subcategory.get(t.subcategoryId) : undefined,
      currency: t.currency,
      paysCreditCard: t.paysCardId ? n.card.get(t.paysCardId) || t.paysCardId : undefined,
      dueDay: t.dueDayOfMonth,
      comment: t.comment,
      [`year${today.year}`]: { plannedBRL: sum(thisYear, 'plannedBRL'), paidBRL: sum(thisYear, 'paidBRL'), months: thisYear },
      [`year${today.year + 1}`]: nextYear.length ? { plannedBRL: sum(nextYear, 'plannedBRL'), months: nextYear } : undefined,
    });
  });
  return {
    today: ym(today.year, today.month),
    note:
      'debts = tracked debts (Finança → Dívidas). A debt is a lens over the budget: its payments are the paid entries of its category/subcategory (and linked installment plans), never logged twice. ' +
      'For a debt in another currency (e.g. USD) the totals are in that currency; a payment without a recorded foreign amount is converted at the average rate actually paid and flagged estimatedConversion. ' +
      'plannedPayments = what is planned to pay it from this month on: entries already on the board plus months of its recurring template not generated yet (onBoardYet false), until the remaining is covered. ' +
      'notYetPlanned > 0 means the planned months do not cover what is still owed. ' +
      'recurringDebtPayments = every recurring template in the Dívidas category (including card bills being paid down), month by month.',
    debts,
    recurringDebtPayments: recurring,
  };
}

// ── Budget: plan vs actual per category ───────────────────────────────────

/** Plans billing a card purchase, when their parcelas exist (else the purchase counts itself). */
function purchasePlanIds(entries) {
  const billed = new Set(entries.map((e) => e.installmentPlanId).filter(Boolean));
  const ids = new Set();
  for (const e of entries) if (billed.has(e.purchaseInstallmentPlanId)) ids.add(e.purchaseInstallmentPlanId);
  return ids;
}

function entryKind(e, purchasePlans) {
  if (e.linkedCreditCardId) return 'fatura';
  if (e.installmentPlanId && purchasePlans.has(e.installmentPlanId)) return 'parcela';
  if (purchasePlans.has(e.purchaseInstallmentPlanId)) return 'parcelado';
  if (e.isQuickExpense) return 'avulso';
  if (e.creditCardId) return 'cartao';
  return 'planejado';
}

/** What this entry counts toward its category's spending (finance-tracker spendCounter). */
function categorySpend(e, kind, today, walletLeft, itemised, cancelled) {
  // Money sent to a wallet counts here only for what its logged spends don't explain.
  if (e.walletTransferTo) return walletLeft.get(e.id) ?? 0;
  const started = e.year < today.year || (e.year === today.year && e.month <= today.month);
  switch (kind) {
    case 'fatura':
    case 'parcelado':
      return 0;
    case 'avulso':
      return paidAmount(e) + (cancelled.get(e.id) ?? 0);
    case 'cartao':
    case 'parcela':
      if (!e.isPaid && !started) return 0;
      return Math.max(0, (e.isPaid ? paidAmount(e) : e.plannedAmount || 0) - (cancelled.get(e.id) ?? 0));
    default:
      return Math.max(0, paidSoFar(e) - (itemised.get(e.id) ?? 0));
  }
}

/** Per month and category: planned vs spent vs left, with subcategories. */
function financeBudget(doc, { from, to, categoryId } = {}, today) {
  const n = names(doc);
  const { entries = [], monthConfigs = [] } = st(doc, 'finance-entries');
  const current = ym(today.year, today.month);
  const lo = (from || current).slice(0, 7);
  const hi = (to || from || current).slice(0, 7);
  const purchasePlans = purchasePlanIds(entries);
  const walletLeft = walletRemainders(entries);
  const cards = st(doc, 'finance-credit-cards').cards || [];
  const itemised = itemisedFaturas(entries, cards);
  const cancelled = cancelledByRefunds(entries, cards);
  const months = new Map();
  const blank = () => ({ planned: 0, spent: 0, plannedUnpaid: 0, unplanned: 0, cardBills: 0, subs: new Map(), count: 0 });
  for (const e of entries) {
    const k = ym(e.year, e.month);
    if (k < lo || k > hi) continue;
    if (categoryId && e.categoryId !== categoryId) continue;
    if (!months.has(k)) months.set(k, new Map());
    const cats = months.get(k);
    if (!cats.has(e.categoryId)) cats.set(e.categoryId, blank());
    const c = cats.get(e.categoryId);
    const kind = entryKind(e, purchasePlans);
    c.count++;
    if (kind === 'fatura') {
      // The bill pays for purchases counted in their own categories.
      c.cardBills += e.plannedAmount || 0;
      continue;
    }
    if (kind === 'parcelado') continue; // its parcelas count, each in its month
    const spent = categorySpend(e, kind, today, walletLeft, itemised, cancelled);
    const planned = kind === 'avulso' ? 0 : Math.max(0, (e.plannedAmount || 0) - (itemised.get(e.id) ?? 0) - (cancelled.get(e.id) ?? 0));
    c.planned += planned;
    c.spent += spent;
    if (kind === 'avulso') c.unplanned += spent;
    else c.plannedUnpaid += Math.max(0, planned - spent);
    const sk = e.subcategoryId || '';
    if (!c.subs.has(sk)) c.subs.set(sk, { planned: 0, spent: 0 });
    const s = c.subs.get(sk);
    s.planned += planned;
    s.spent += spent;
  }
  const rows = [...months.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([k, cats]) => {
      const cfg = monthConfigs.find((c) => ym(c.year, c.month) === k);
      const categories = [...cats.entries()]
        .map(([id, c]) =>
          compact({
            categoryId: id,
            category: n.category.get(id) || id,
            plannedBRL: reais(c.planned),
            spentBRL: reais(c.spent),
            leftOfPlanBRL: reais(c.planned - c.spent),
            overPlan: c.spent > c.planned && c.planned > 0 ? true : undefined,
            plannedStillUnpaidBRL: reais(c.plannedUnpaid),
            unplannedSpendingBRL: c.unplanned ? reais(c.unplanned) : undefined,
            cardBillsPlannedBRL: c.cardBills ? reais(c.cardBills) : undefined,
            subcategories: [...c.subs.entries()]
              .filter(([, s]) => s.planned || s.spent)
              .sort((a, b) => b[1].spent - a[1].spent || b[1].planned - a[1].planned)
              .map(([sid, s]) => compact({ subcategory: sid ? n.subcategory.get(sid) || sid : '(none)', subcategoryId: sid || undefined, plannedBRL: reais(s.planned), spentBRL: reais(s.spent) })),
          })
        )
        .filter((c) => c.plannedBRL || c.spentBRL || c.cardBillsPlannedBRL)
        .sort((a, b) => (b.spentBRL || 0) - (a.spentBRL || 0));
      const tot = (f) => round(categories.reduce((s, c) => s + (c[f] || 0), 0));
      return compact({
        month: k,
        status: k < current ? 'closed' : k === current ? 'current' : 'future',
        plannedSalaryBRL: reais(cfg?.plannedSalary),
        receivedSalaryBRL: reais(cfg?.actualSalary),
        plannedBRL: tot('plannedBRL'),
        spentBRL: tot('spentBRL'),
        unplannedSpendingBRL: tot('unplannedSpendingBRL'),
        categories,
      });
    });
  return {
    note:
      'Plan vs actual by what the money was FOR (Finança → Insights → Categorias rule). plannedBRL = the planned board (bills, recurring, installments, planned card charges); ' +
      'spentBRL = paid, partial payments included, plus quick (unplanned) spending; a card purchase counts in its own category (one in installments counts one installment per month, planned and spent, not the whole amount when bought), so a card bill counts (planned and spent) only for the part with no logged purchase; a bill linked for display only counts 0 (cardBillsPlannedBRL). ' +
      'Money sent to someone\'s wallet counts only for the part their logged spends do not explain; those spends count in their own categories. ' +
      'leftOfPlanBRL negative / overPlan = spent more than planned. Future months only hold what is already on the board. ' +
      'For cash out of the account per month use finance_months; for the rows behind a number use finance_entries with categoryId.',
    months: rows,
  };
}

// ── Plans: recurring bills and installment plans ──────────────────────────

function financePlans(doc, { year } = {}, today) {
  const n = names(doc);
  const entries = st(doc, 'finance-entries').entries || [];
  const y = year || today.year;
  const current = ym(today.year, today.month);
  const recurring = (st(doc, 'finance-templates').templates || [])
    .filter((t) => t.isRecurring !== false)
    .map((t) => {
      const months = templateSchedule(t, y, entries);
      const yearly = round(months.reduce((s, r) => s + (r.plannedBRL || 0), 0));
      if (!months.length) return null;
      return compact({
        templateId: t.id,
        name: t.name,
        category: n.category.get(t.categoryId) || t.categoryId,
        subcategory: t.subcategoryId ? n.subcategory.get(t.subcategoryId) : undefined,
        usualMonthlyBRL: reais(t.plannedAmount),
        currency: t.currency,
        usualMonthlyNative: t.currency ? units(t.nativePlannedAmount) : undefined,
        dueDay: t.dueDayOfMonth,
        perLesson: t.lessons ? true : undefined,
        chargedToCard: t.creditCardId ? n.card.get(t.creditCardId) : undefined,
        isCardBillFor: t.linkedCreditCardId ? n.card.get(t.linkedCreditCardId) : undefined,
        paysCard: t.paysCardId ? n.card.get(t.paysCardId) : undefined,
        comment: t.comment,
        yearPlannedBRL: yearly,
        yearPaidBRL: round(months.reduce((s, r) => s + (r.paidBRL || 0), 0)),
        months,
      });
    })
    .filter(Boolean)
    .sort((a, b) => b.yearPlannedBRL - a.yearPlannedBRL);
  const installments = (st(doc, 'finance-installments').plans || []).map((p) => {
    const own = entries.filter((e) => e.installmentPlanId === p.id);
    const start = ym(p.startYear, p.startMonth);
    const end = addMonths(start, (p.numberOfMonths || 1) - 1);
    const elapsed = Math.max(0, Math.min(p.numberOfMonths, (Number(current.slice(0, 4)) - p.startYear) * 12 + (today.month - p.startMonth) + 1));
    const paid = own.filter((e) => e.isPaid).length;
    return compact({
      id: p.id,
      name: p.name,
      purchaseEntryId: p.purchaseEntryId,
      dueDay: p.dueDayOfMonth,
      comment: p.comment,
      category: n.category.get(p.categoryId) || p.categoryId,
      chargedToCard: p.creditCardId ? n.card.get(p.creditCardId) || p.creditCardId : undefined,
      totalBRL: reais(p.totalAmount),
      monthlyBRL: reais(p.monthlyAmount),
      installments: p.numberOfMonths,
      firstMonth: start,
      lastMonth: end,
      installmentsDueSoFar: elapsed,
      installmentsMarkedPaid: p.creditCardId ? undefined : paid,
      installmentsLeftAfterThisMonth: Math.max(0, p.numberOfMonths - elapsed),
      stillToPayAfterThisMonthBRL: reais(Math.max(0, p.numberOfMonths - elapsed) * (p.monthlyAmount || 0)),
      status: current > end ? 'finished' : current < start ? 'not started' : 'running',
    });
  });
  const cards = (st(doc, 'finance-credit-cards').cards || []).map((c) =>
    compact({ id: c.id, name: c.name, creditLimitBRL: reais(c.creditLimit), closingDay: c.closingDay, dueDay: c.dueDay })
  );
  const monthly = {};
  for (const r of recurring) for (const m of r.months) monthly[m.month] = round((monthly[m.month] || 0) + (m.plannedBRL || 0));
  return {
    year: y,
    note:
      'Recurring templates generate a budget entry each month they bill; months: per month, the entry when it exists (onBoardYet) or the template amount. ' +
      'A charge on a card (chargedToCard) is paid through that card\'s bill, so do not add it to the bill again. ' +
      'Card installment parcelas are paid through the card bill, so only installmentsDueSoFar is given for them.',
    recurringTotalByMonthBRL: monthly,
    recurring,
    installmentPlans: installments.sort((a, b) => (a.status === b.status ? 0 : a.status === 'running' ? -1 : 1)),
    creditCards: cards,
  };
}

module.exports = { categorySpend, entryKind, purchasePlanIds, financeDebts, financeBudget, financePlans, templateBilledMonths, addMonths };
