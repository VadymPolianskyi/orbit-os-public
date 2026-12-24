const fin = require('../financeInsights');

const today = { year: 2026, month: 12 };
const doc = (parts) => Object.fromEntries(Object.entries(parts).map(([k, state]) => [k, { state, version: 1 }]));

// A debt owed in dollars, paid from its subcategory by a recurring template (the Loan shape).
function usdDebtDoc() {
  return doc({
    'finance-categories': {
      categories: [{ id: 'cat-dividas', name: 'Dívidas' }, { id: 'food', name: 'Alimentação' }],
      subcategories: [{ id: 'sub-y', categoryId: 'cat-dividas', name: 'Dívida Loan' }],
    },
    'finance-debts': { debts: [{ id: 'd1', name: 'Loan', currency: 'USD', totalAmount: 500000, categoryId: 'cat-dividas', subcategoryId: 'sub-y' }] },
    'finance-templates': {
      templates: [
        {
          id: 't1', name: 'Loan', categoryId: 'cat-dividas', subcategoryId: 'sub-y', plannedAmount: 500000, isRecurring: true,
          recurringMonths: [], recurringYears: [2026, 2027], currency: 'USD', nativePlannedAmount: 100000,
          monthlyAmounts: { 2027: { 3: 0 } }, skippedMonths: { 2026: [1, 2, 3, 4, 5, 6, 7, 8, 9] },
        },
      ],
    },
    'finance-entries': {
      monthConfigs: [],
      entries: [
        // Old payment in reais only: converted at the rate actually paid (5.0).
        { id: 'e0', year: 2026, month: 9, categoryId: 'cat-dividas', subcategoryId: 'sub-y', name: 'Dívida Y', plannedAmount: 500000, actualAmount: 500000, isPaid: true },
        { id: 'e1', year: 2026, month: 10, templateId: 't1', categoryId: 'cat-dividas', subcategoryId: 'sub-y', name: 'Loan', plannedAmount: 500000, actualAmount: 500000, isPaid: true, currency: 'USD', nativePlannedAmount: 100000, nativePaidAmount: 100000, paidDate: '2026-10-05' },
        { id: 'e2', year: 2026, month: 11, templateId: 't1', categoryId: 'cat-dividas', subcategoryId: 'sub-y', name: 'Loan', plannedAmount: 500000, actualAmount: 500000, isPaid: true, currency: 'USD', nativePlannedAmount: 100000, nativePaidAmount: 100000 },
        // Leftover unpaid row in a past month: not a plan, reported apart.
        { id: 'old', year: 2026, month: 11, categoryId: 'cat-dividas', subcategoryId: 'sub-y', name: 'Dívida Y', plannedAmount: 900000, isPaid: false },
        // This month, on the board and unpaid.
        { id: 'e3', year: 2026, month: 12, templateId: 't1', categoryId: 'cat-dividas', subcategoryId: 'sub-y', name: 'Loan', plannedAmount: 520000, isPaid: false, currency: 'USD', nativePlannedAmount: 100000 },
      ],
    },
  });
}

describe('finance_debts', () => {
  test('a USD debt: paid in dollars, old BRL payments converted and flagged, schedule from the board and the template', () => {
    const { debts } = fin.financeDebts(usdDebtDoc(), today);
    const y = debts[0];
    expect(y).toMatchObject({ name: 'Loan', currency: 'USD', totalUSD: 5000, paidUSD: 3000, remainingUSD: 2000, percentPaid: 60, rateBRLPer1: 5 });
    expect(y.payments[0]).toMatchObject({ month: '2026-09', paidBRL: 5000, paidUSD: 1000, estimatedConversion: true });
    expect(y.payments[1].estimatedConversion).toBeUndefined();
    // Dec is on the board; Jan comes from the template; Mar 2027 is paused (0) and skipped.
    expect(y.plannedPayments.map((p) => [p.month, p.plannedUSD, p.onBoardYet])).toEqual([
      ['2026-12', 1000, true],
      ['2027-01', 1000, false],
    ]);
    expect(y).toMatchObject({ plannedFromNowUSD: 2000, notYetPlannedUSD: 0, expectedPayoffMonth: '2027-01', payoffBasis: 'planned payments' });
    expect(y.unpaidRowsInPastMonths).toEqual([expect.objectContaining({ month: '2026-11', entryId: 'old' })]);
  });

  test('when the plan does not cover the rest, it says so and falls back to the pace', () => {
    const d = usdDebtDoc();
    d['finance-debts'].state.debts[0].totalAmount = 1000000; // US$10k
    d['finance-templates'].state.templates[0].recurringYears = [2026]; // plan ends this month
    const y = fin.financeDebts(d, today).debts[0];
    expect(y.remainingUSD).toBe(7000);
    expect(y).toMatchObject({ plannedFromNowUSD: 1000, notYetPlannedUSD: 6000 });
    expect(y.payoffBasis).toMatch(/pace/);
  });

  test('a card charge in the debt category is not a payment', () => {
    const d = usdDebtDoc();
    d['finance-entries'].state.entries.push({ id: 'cc', year: 2026, month: 10, categoryId: 'cat-dividas', subcategoryId: 'sub-y', plannedAmount: 999900, isPaid: true, creditCardId: 'nu' });
    expect(fin.financeDebts(d, today).debts[0].paidUSD).toBe(3000);
  });

  test('recurring Dívidas templates are listed month by month', () => {
    const { recurringDebtPayments } = fin.financeDebts(usdDebtDoc(), today);
    expect(recurringDebtPayments[0]).toMatchObject({ name: 'Loan', year2026: { plannedBRL: 15200, paidBRL: 10000 } });
    expect(recurringDebtPayments[0].year2027.months.map((m) => m.month)).not.toContain('2027-03');
  });
});

describe('finance_budget', () => {
  test('plan vs spent per category; card purchases count in their category, the bill counts 0', () => {
    const d = doc({
      'finance-categories': {
        categories: [{ id: 'food', name: 'Alimentação' }, { id: 'cat-dividas', name: 'Dívidas' }],
        subcategories: [{ id: 'mkt', categoryId: 'food', name: 'Mercado' }],
      },
      'finance-entries': {
        monthConfigs: [{ year: 2026, month: 12, plannedSalary: 1000000, actualSalary: 900000 }],
        entries: [
          { id: 'a', year: 2026, month: 12, categoryId: 'food', subcategoryId: 'mkt', plannedAmount: 100000, actualAmount: 40000, isPaid: false },
          { id: 'b', year: 2026, month: 12, categoryId: 'food', subcategoryId: 'mkt', plannedAmount: 80000, actualAmount: 80000, isPaid: true, isQuickExpense: true },
          { id: 'c', year: 2026, month: 12, categoryId: 'food', plannedAmount: 30000, isPaid: false, creditCardId: 'nu' },
          { id: 'f', year: 2026, month: 12, categoryId: 'cat-dividas', plannedAmount: 200000, isPaid: true, linkedCreditCardId: 'nu' },
          { id: 'x', year: 2026, month: 11, categoryId: 'food', plannedAmount: 1, isPaid: true },
        ],
      },
    });
    const { months } = fin.financeBudget(d, {}, today);
    expect(months).toHaveLength(1);
    const food = months[0].categories.find((c) => c.category === 'Alimentação');
    // planned 1000 + card 300; spent 400 partial + 800 quick + 300 card charge (month started)
    expect(food).toMatchObject({ plannedBRL: 1300, spentBRL: 1500, leftOfPlanBRL: -200, overPlan: true, unplannedSpendingBRL: 800, plannedStillUnpaidBRL: 600 });
    expect(food.subcategories[0]).toMatchObject({ subcategory: 'Mercado', plannedBRL: 1000, spentBRL: 1200 });
    const debts = months[0].categories.find((c) => c.category === 'Dívidas');
    expect(debts).toMatchObject({ plannedBRL: 0, spentBRL: 0, cardBillsPlannedBRL: 2000 });
    expect(months[0]).toMatchObject({ status: 'current', receivedSalaryBRL: 9000 });
  });
});

describe('finance_budget card bills', () => {
  test('a bill counts only for the part with no logged purchase', () => {
    const d = doc({
      'finance-categories': { categories: [{ id: 'cat-dividas', name: 'Dívidas' }, { id: 'food', name: 'Alimentação' }], subcategories: [] },
      'finance-credit-cards': { cards: [{ id: 'nu', name: 'Nubank', closingDay: 26, dueDay: 4 }] },
      'finance-entries': {
        monthConfigs: [],
        entries: [
          { id: 'p', year: 2026, month: 10, categoryId: 'food', name: 'Mercado', plannedAmount: 40000, actualAmount: 40000, isPaid: true, isQuickExpense: true, creditCardId: 'nu', paidDate: '2026-10-10' },
          { id: 'f', year: 2026, month: 11, categoryId: 'cat-dividas', name: 'Fatura Nubank', plannedAmount: 100000, actualAmount: 100000, isPaid: true, paysCardId: 'nu' },
        ],
      },
    });
    const { months } = fin.financeBudget(d, { from: '2026-10', to: '2026-11' }, today);
    expect(months.map((m) => m.spentBRL)).toEqual([400, 600]);
    expect(months[1].categories[0]).toMatchObject({ plannedBRL: 600, spentBRL: 600 });
  });
});

describe('finance_budget card purchases in installments', () => {
  const p = (month, over = {}) => ({ id: `p${month}`, year: 2026, month, categoryId: 'subs', name: 'Finclass', plannedAmount: 10000, isPaid: false, creditCardId: 'nu', installmentPlanId: 'plan', ...over });
  const buy = { id: 'buy', year: 2026, month: 9, categoryId: 'subs', name: 'Finclass', plannedAmount: 30000, actualAmount: 30000, isPaid: true, isQuickExpense: true, creditCardId: 'nu', paidDate: '2026-09-10', purchaseInstallmentPlanId: 'plan' };
  const budget = (entries) => fin.financeBudget(doc({
    'finance-categories': { categories: [{ id: 'subs', name: 'Assinaturas' }], subcategories: [] },
    'finance-credit-cards': { cards: [{ id: 'nu', name: 'Nubank' }] },
    'finance-entries': { monthConfigs: [], entries },
  }), { from: '2026-09', to: '2026-12' }, today).months.map((m) => m.spentBRL);

  test('count one installment per month, not the whole purchase when it was bought', () => {
    expect(budget([buy, p(10), p(11), p(12)])).toEqual([0, 100, 100, 100]);
  });

  test('a refund cancels the installments still to come; only the rest is money back', () => {
    const refund = { id: 'r', year: 2026, month: 11, categoryId: 'subs', name: 'Finclass', plannedAmount: -30000, actualAmount: -30000, isPaid: true, isQuickExpense: true, creditCardId: 'nu', paidDate: '2026-11-05', refundOf: 'buy' };
    const spent = budget([buy, p(10), p(11), p(12), refund]);
    expect(spent.reduce((a, b) => a + b, 0)).toBe(0);
    expect(spent[1]).toBe(100);
  });
});

describe('finance_plans', () => {
  test('recurring templates month by month and installment progress', () => {
    const d = usdDebtDoc();
    d['finance-installments'] = { state: { plans: [{ id: 'p', name: 'Tênis', categoryId: 'food', totalAmount: 60000, monthlyAmount: 10000, numberOfMonths: 6, startYear: 2026, startMonth: 10, creditCardId: 'nu' }] }, version: 1 };
    const r = fin.financePlans(d, {}, today);
    expect(r.recurring[0]).toMatchObject({ name: 'Loan', yearPlannedBRL: 15200, yearPaidBRL: 10000 });
    expect(r.recurringTotalByMonthBRL['2026-12']).toBe(5200);
    expect(r.installmentPlans[0]).toMatchObject({ lastMonth: '2027-03', installmentsDueSoFar: 3, installmentsLeftAfterThisMonth: 3, stillToPayAfterThisMonthBRL: 300, status: 'running' });
  });
});
