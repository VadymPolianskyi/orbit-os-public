// Wrong answers the connector gave before 2026-12-22: each failed on the old code.
const d = require('../data');
const fin = require('../financeInsights');
const fm = require('../financeManage');

const k = (state, version = 1) => ({ state, version });
const categories = k({ categories: [{ id: 'food', name: 'Alimentação' }, { id: 'w', name: 'Carteira Joyce' }, { id: 'edu', name: 'Educação' }], subcategories: [] }, 3);
const base = { year: 2026, month: 11, isPaid: true };

const walletDoc = () => ({
  'finance-categories': categories,
  'finance-entries': k({
    monthConfigs: [],
    entries: [
      { ...base, id: 't', categoryId: 'w', name: '→ Joyce', plannedAmount: 100000, actualAmount: 100000, isQuickExpense: true, walletTransferTo: 'joyce', paidDate: '2026-11-02' },
      { ...base, id: 's', categoryId: 'food', name: 'Padaria', plannedAmount: 30000, actualAmount: 30000, isQuickExpense: true, paidFromWallet: 'joyce', paidDate: '2026-11-05' },
    ],
  }, 2),
});

test('month totals count money sent to a wallet once, not again when it is spent', () => {
  const [m] = d.financeMonths(walletDoc()).months;
  expect(m).toMatchObject({ spentBRL: 1000, quickSpendingBRL: 1000, spentByCategoryBRL: { 'Carteira Joyce': 1000 } });
});

test('the budget by category counts a wallet transfer only for what its spends do not explain', () => {
  const [m] = fin.financeBudget(walletDoc(), { from: '2026-11' }, { year: 2026, month: 12 }).months;
  expect(m.spentBRL).toBe(1000);
  expect(Object.fromEntries(m.categories.map((c) => [c.categoryId, c.spentBRL]))).toEqual({ w: 700, food: 300 });
});

test('events are filtered by their startDate', () => {
  const events = { events: [{ id: 'a', startDate: '2026-12-20T20:00:00-03:00' }, { id: 'b', startDate: '2027-02-01' }, { id: 'c', startDate: null }] };
  expect(d.eventsView(events, [], { from: '2026-12', to: '2026-12' }).found.map((e) => e.id)).toEqual(['a', 'c']);
});

test('a bill paid per lesson costs its lessons, in the plan and when it is edited', () => {
  // Mondays and Wednesdays at R$ 50: November 2026 has 5 + 4, December 4 + 5.
  const lessons = { rates: [{ from: '2000-01', rate: 5000 }], people: [{ personId: 'joyce', name: 'Joyce', weekdays: [1, 3] }], adjustments: { '2026-12': [{ personId: 'joyce', delta: -2 }] } };
  const doc = {
    'finance-categories': categories,
    'finance-templates': k({ templates: [{ id: 't1', name: 'Inglês', categoryId: 'edu', plannedAmount: 99900, isRecurring: true, recurringMonths: [], recurringYears: [], lessons }] }, 2),
    'finance-entries': k({ entries: [{ id: 'e', year: 2026, month: 12, templateId: 't1', categoryId: 'edu', name: 'Inglês', plannedAmount: 35000, isPaid: false }], monthConfigs: [] }, 2),
  };
  const { recurring } = fin.financePlans(doc, { year: 2026 }, { year: 2026, month: 12 });
  expect(recurring[0].months.find((m) => m.month === '2026-11').plannedBRL).toBe(450);
  fm.updateRecurring(doc, { templateId: 't1', name: 'Inglês 2' }, '2026-12-18');
  expect(doc['finance-entries'].state.entries[0]).toMatchObject({ name: 'Inglês 2', plannedAmount: 35000 });
});

test('investment wallets and transactions carry their real fields and ids', () => {
  const doc = {
    'investment-wallets': k({ wallets: [{ id: 'w1', name: 'Banco', defaultCurrency: 'BRL', hidden: true, caixinhas: [{ id: 'cx', name: 'Viagem' }] }] }),
    'investment-assets': k({ assets: [{ id: 'usd', symbol: 'USD', assetClass: 'Cash' }] }),
    'investment-transactions': k({ transactions: [{ id: 't', date: '2026-12-01', transactionType: 'Deposit', assetClass: 'Cash', assetId: 'usd', walletId: 'w1', caixinhaId: 'cx', amount: 10, rate: 1, linkGroupId: 'g' }] }),
  };
  expect(d.investmentReference(doc).wallets).toEqual([{ id: 'w1', name: 'Banco', defaultCurrency: 'BRL', hidden: true, caixinhas: [{ id: 'cx', name: 'Viagem' }] }]);
  expect(d.investmentTransactions(doc).rows[0]).toMatchObject({ assetId: 'usd', walletId: 'w1', caixinha: 'Viagem', caixinhaId: 'cx', linkGroupId: 'g' });
});
