const fm = require('../financeManage');
const iw = require('../investmentWrites');
const { createMarket, taxReference } = require('../market');
const { InputError } = require('../data');

const k = (state, version = 1) => ({ state, version });
function finDoc() {
  return {
    'finance-categories': k({ categories: [{ id: 'casa', name: 'Casa' }, { id: 'div', name: 'Dívidas' }, { id: 'imp', name: 'Impostos' }], subcategories: [{ id: 'yura', categoryId: 'div', name: 'Loan' }] }),
    'finance-templates': k({ templates: [{ id: 't1', name: 'Aluguel', categoryId: 'casa', plannedAmount: 300000, isRecurring: true, recurringMonths: [], recurringYears: [] }] }, 2),
    'finance-entries': k({
      monthConfigs: [{ year: 2026, month: 10, plannedSalary: 4000000, actualSalary: 5000000 }, { year: 2026, month: 11, plannedSalary: 5000000 }],
      entries: [
        { id: 'a10', year: 2026, month: 10, templateId: 't1', categoryId: 'casa', name: 'Aluguel', plannedAmount: 300000, actualAmount: 300000, isPaid: true },
        { id: 'a12', year: 2026, month: 12, templateId: 't1', categoryId: 'casa', name: 'Aluguel', plannedAmount: 300000, isPaid: false },
        { id: 'a01', year: 2027, month: 1, templateId: 't1', categoryId: 'casa', name: 'Aluguel', plannedAmount: 300000, isPaid: false },
        { id: 'das', year: 2026, month: 11, categoryId: 'imp', name: 'Receita Federal', plannedAmount: 260000, actualAmount: 265000, isPaid: true, paidDate: '2026-11-20' },
        { id: 'das2', year: 2026, month: 12, categoryId: 'imp', name: 'Receita Federal', plannedAmount: 270000, predictedAmount: 270000, isTaxPrediction: true, isPaid: false },
        { id: 'ipva', year: 2026, month: 3, categoryId: 'imp', name: 'IPVA', plannedAmount: 150000, isPaid: false },
      ],
    }, 2),
    'finance-installments': k({ plans: [{ id: 'p1', name: 'Sofá' }] }),
  };
}

describe('debts', () => {
  test('add, edit and delete a USD debt; payments source is required and checked', () => {
    const d = finDoc();
    expect(() => fm.addDebt(d, { name: 'X', total: 10 })).toThrow(InputError);
    expect(() => fm.addDebt(d, { name: 'X', total: 10, categoryId: 'casa', subcategoryId: 'yura' })).toThrow(/not in Casa/);
    expect(() => fm.addDebt(d, { name: 'X', total: 10, installmentPlanIds: ['nope'] })).toThrow(/installment plan/);
    const { added } = fm.addDebt(d, { name: 'Loan', total: 20000, currency: 'USD', categoryId: 'div', subcategoryId: 'yura', openingPaid: 5000 });
    expect(d['finance-debts']).toMatchObject({ version: 1 });
    expect(d['finance-debts'].state.debts[0]).toMatchObject({ totalAmount: 2000000, currency: 'USD', openingPaid: 500000, color: expect.any(String) });
    fm.updateDebt(d, { debtId: added.id, total: 25000, comment: 'sem juros', subcategoryId: null });
    expect(d['finance-debts'].state.debts[0]).toMatchObject({ totalAmount: 2500000, comment: 'sem juros' });
    expect(d['finance-debts'].state.debts[0].subcategoryId).toBeUndefined();
    expect(() => fm.updateDebt(d, { debtId: added.id, categoryId: null })).toThrow(/categoryId or installmentPlanIds/);
    fm.deleteDebt(d, { debtId: added.id });
    expect(d['finance-debts'].state.debts).toEqual([]);
    expect(d['finance-entries'].state.entries).toHaveLength(6);
  });
});

describe('recurring bills', () => {
  test('a new amount from a month on: past and paid keep theirs, unpaid future entries follow', () => {
    const d = finDoc();
    const r = fm.updateRecurring(d, { templateId: 't1', amountBRL: 3200, amountFrom: '2027-01' }, '2026-12-20');
    const t = d['finance-templates'].state.templates[0];
    expect(t.plannedAmount).toBe(320000);
    expect(t.monthlyAmounts).toEqual({ 2026: { 10: 300000, 12: 300000 } });
    const e = (id) => d['finance-entries'].state.entries.find((x) => x.id === id);
    expect(e('a10').plannedAmount).toBe(300000);
    expect(e('a12').plannedAmount).toBe(300000);
    expect(e('a01').plannedAmount).toBe(320000);
    expect(r.entriesUpdated).toBe(2);
  });
  test('one month only, skip a month (its unpaid entry goes), add a new bill', () => {
    const d = finDoc();
    fm.updateRecurring(d, { templateId: 't1', amountBRL: 100, amountMonths: ['2026-12'], skipMonths: ['2027-01'], dueDay: 5 }, '2026-12-20');
    const e = (id) => d['finance-entries'].state.entries.find((x) => x.id === id);
    expect(e('a12')).toMatchObject({ plannedAmount: 10000, dueDayOfMonth: 5 });
    expect(e('a01')).toBeUndefined();
    expect(d['finance-templates'].state.templates[0].skippedMonths).toEqual({ 2027: [1] });
    const { added } = fm.addRecurring(d, { name: 'Escola', amountBRL: 900, categoryId: 'casa', months: [2, 3] });
    expect(d['finance-templates'].state.templates[1]).toMatchObject({ id: added.id, plannedAmount: 90000, isRecurring: true, recurringMonths: [2, 3], recurringYears: [] });
    expect(() => fm.addRecurring(d, { name: 'Loan', amountBRL: 5000, categoryId: 'div', currency: 'USD' })).toThrow(/nativeAmount/);
  });
  test('a subscription moves to a card, and its unpaid months with it', () => {
    const d = finDoc();
    d['finance-credit-cards'] = k({ cards: [{ id: 'nu', name: 'Nubank' }] });
    expect(() => fm.updateRecurring(d, { templateId: 't1', chargedToCardId: 'nope' }, '2026-12-20')).toThrow(/no credit card/);
    fm.updateRecurring(d, { templateId: 't1', chargedToCardId: 'nu' }, '2026-12-20');
    const e = (id) => d['finance-entries'].state.entries.find((x) => x.id === id);
    expect(e('a12').creditCardId).toBe('nu');
    fm.updateRecurring(d, { templateId: 't1', chargedToCardId: null }, '2026-12-20');
    expect(e('a12').creditCardId).toBeUndefined();
  });
});

test('taxes: DAS by income month, paid in the next one, with the effective rate', () => {
  const r = fm.financeTaxes(finDoc(), { year: 2026 });
  const oct = r.das.find((x) => x.incomeMonth === '2026-10');
  expect(oct).toMatchObject({ paidIn: '2026-11', incomeBRL: 50000, incomeIsActual: true, dasBRL: 2650, status: 'paid', effectiveRatePct: 5.3 });
  expect(r.das.find((x) => x.incomeMonth === '2026-11')).toMatchObject({ dasBRL: 2700, status: 'forecast', incomeIsActual: false });
  expect(r.totals).toMatchObject({ dasPaidBRL: 2650, dasStillToPayBRL: 2700 });
  expect(r.otherTaxes).toEqual([expect.objectContaining({ name: 'IPVA', plannedBRL: 1500 })]);
});

describe('investments', () => {
  const invDoc = () => ({
    'investment-wallets': k({ wallets: [{ id: 'w1', name: 'IBKR' }, { id: 'w2', name: 'Nubank', caixinhas: [{ id: 'cx', name: 'Carro' }] }] }),
    'investment-assets': k({ assets: [{ id: 'aapl', symbol: 'AAPL', assetClass: 'Stock', currentPrice: 200 }, { id: 'usd', symbol: 'USD', assetClass: 'Cash', currentPrice: 1 }] }),
    'investment-transactions': k({ transactions: [
      { id: 'b1', date: '2026-01-02', transactionType: 'Buy', assetClass: 'Stock', walletId: 'w1', assetId: 'aapl', amount: 10, rate: 150, currency: 'USD' },
      { id: 's1', date: '2026-06-02', transactionType: 'Sell', assetClass: 'Stock', walletId: 'w1', assetId: 'aapl', amount: 4, rate: 180, currency: 'USD', linkGroupId: 'g' },
    ] }),
  });
  test('descriptions and links: set, append without duplicates, clear', () => {
    const d = invDoc();
    iw.updateAsset(d, { assetId: 'aapl', descriptionEn: ' Apple Inc. ', references: [{ label: 'IR', url: 'https://investor.apple.com' }], sector: 'Technology' });
    iw.updateAsset(d, { assetId: 'aapl', addReferences: [{ label: 'IR', url: 'https://investor.apple.com' }, { label: '10-K', url: 'https://sec.gov/x' }] });
    const a = d['investment-assets'].state.assets[0];
    expect(a).toMatchObject({ descriptionEn: 'Apple Inc.', sector: 'Technology', currentPrice: 200 });
    expect(a.references.map((r) => r.label)).toEqual(['IR', '10-K']);
    iw.updateAsset(d, { assetId: 'aapl', sector: null });
    expect(a.sector).toBeUndefined();
    expect(() => iw.updateAsset(d, { assetId: 'aapl', references: [{ label: 'x', url: 'javascript:1' }] })).toThrow(InputError);
    expect(() => iw.addAsset(d, { symbol: 'aapl', assetClass: 'Stock' })).toThrow(/already exists/);
    expect(iw.investmentAssets(d, { assetId: 'aapl' }).assets[0].references).toHaveLength(2);
  });
  test('holdings from the log, transactions added', () => {
    const d = invDoc();
    const h = iw.investmentHoldings(d).holdings[0];
    expect(h).toMatchObject({ symbol: 'AAPL', quantity: 6, costUSD: 900, avgCostUSD: 150, valueUSD: 1200, gainUSD: 300 });
    expect(() => iw.addTransaction(d, { date: '2026-12-01', transactionType: 'Dividend', assetId: 'usd', walletId: 'w1', amount: 5, rateUSD: 1 })).toThrow(/sourceAssetId/);
    iw.addTransaction(d, { date: '2026-12-01', transactionType: 'Dividend', assetId: 'usd', walletId: 'w1', amount: 5, rateUSD: 1, sourceAssetId: 'aapl' });
    expect(d['investment-transactions'].state.transactions.at(-1)).toMatchObject({ assetClass: 'Cash', sourceAssetId: 'aapl', rate: 1 });
    expect(() => iw.addTransaction(d, { date: '2026-12-01', transactionType: 'Deposit', assetId: 'usd', walletId: 'w2', caixinhaId: 'no', amount: 1, rateUSD: 1 })).toThrow(/caixinha/);
  });
});

describe('market', () => {
  const now = () => new Date('2026-12-20T12:00:00Z');
  const fetchJson = vi.fn(async (url) => {
    if (url.includes('sgs.432')) return [{ data: '18/12/2026', valor: '14.25' }, { data: '28/01/2027', valor: '14.25' }];
    if (url.includes('bcdata.sgs')) return [{ data: '17/12/2026', valor: '1.5' }];
    if (url.includes('Expectativas')) return { value: [{ Data: '2026-12-11', DataReferencia: '2027', Mediana: 13 }, { Data: '2026-12-11', DataReferencia: '2028', Mediana: 11 }, { Data: '2026-12-04', DataReferencia: '2027', Mediana: 13.5 }] };
    if (url.includes('yahoo')) return { chart: { result: [{ meta: { currency: 'BRL', regularMarketPrice: 44, regularMarketTime: 1797628200 }, indicators: { quote: [{ close: [40, null, 44] }] } }] } };
    throw new Error('unexpected ' + url);
  });
  test('rates skip future-dated values, Focus takes the latest survey; cached', async () => {
    const m = createMarket({ fetchJson, now });
    const r = await m.rates();
    expect(r.rates.selicTarget.latest).toEqual({ date: '2026-12-18', value: 14.25 });
    expect(r.focusExpectations.Selic).toEqual({ surveyDate: '2026-12-11', medianByYear: { 2027: 13, 2028: 11 } });
    const n = fetchJson.mock.calls.length;
    await m.rates();
    expect(fetchJson.mock.calls.length).toBe(n);
  });
  test('quotes, and a bad symbol is refused before any request', async () => {
    const m = createMarket({ fetchJson, now });
    const q = await m.quote({ symbols: ['petr4.sa'] });
    expect(q.quotes[0]).toMatchObject({ symbol: 'PETR4.SA', price: 44, change_1mo_pct: 10 });
    await expect(m.quote({ symbols: ['a/b?c'] })).rejects.toThrow(InputError);
  });
  test('tax reference by topic', () => {
    expect(taxReference({ topic: 'fixedincome' }).fixedIncome.regressiveTable.over720days).toBe('15%');
    expect(() => taxReference({ topic: 'nope' })).toThrow(InputError);
  });
});
