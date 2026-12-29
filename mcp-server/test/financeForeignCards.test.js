const fc = require('../financeForeignCards');
const fw = require('../financeWrites');
const { createMarket } = require('../market');
const { InputError } = require('../lib');

const today = '2026-12-29';
const rates = { UAH: 0.125 };
const doc = () => ({ 'finance-categories': { version: 3, state: { categories: [{ id: 'sub', name: 'Assinaturas' }, { id: 'home', name: 'Casa' }], subcategories: [{ id: 'tv', categoryId: 'sub', name: 'TV' }] } } });
const entries = (d) => d['finance-entries'].state.entries;
const cards = (d) => d['finance-foreign-wallets'].state.wallets;
const add = (d, a, opts = {}) => fc.addMovement(d, a, 'joyce', { today, rates, ...opts });
const read = (d, a = {}) => fc.cardsView(d, a, { today, rates }).cards[0];

/** The case of finance-tracker's foreignWalletSelectors.test.ts: ₴10,000 owed on 1 Dec at 3% a month. */
function used() {
  const d = doc();
  const { cardId } = fc.saveCard(d, { name: 'Mono', startOwed: 10000, startDate: '2026-12-01', creditLimit: 50000, monthlyRatePercent: 3 }, today).added;
  const spend = add(d, { kind: 'spend', amount: 2000, name: 'Netflix', categoryId: 'sub', subcategoryId: 'tv', date: '2026-12-11' }).added.id;
  const interest = add(d, { kind: 'interest', amount: 300, date: '2026-12-16' }).added.id;
  const payment = add(d, { kind: 'payment', amount: 5000, amountBRL: 640, date: '2026-12-21' }).added.id;
  return { d, cardId, spend, interest, payment };
}

describe('cards in another currency', () => {
  test('debt, free limit, interest and the month match the app', () => {
    const { d, cardId } = used();
    const c = read(d);
    expect(c).toMatchObject({ cardId, currency: 'UAH', owed: 7300, available: 42700, balanceBRL: -912.5, start: { date: '2026-12-01', balance: -10000 } });
    const accrued = Math.round((1_230_000 * 5 + 730_000 * 8) * 0.03 * (12 / 365)) / 100;
    expect(c.interest).toEqual({ monthlyRatePercent: 3, estimatedNotChargedYet: accrued, estimatedPerMonthAtThisDebt: 219, chargedInTotal: 300 });
    expect(c.month).toMatchObject({ month: '2026-12', spent: 2000, interest: 300, paidIn: 5000 });
    expect(c.month.movements.map((m) => [m.kind, m.amount, m.amountBRL])).toEqual([['payment', 5000, 640], ['interest', 300, 37.5], ['spend', 2000, 250]]);
    expect(read(d, { month: '2026-11' }).month.movements).toEqual([]);
  });

  test('movements are saved exactly as the app saves them', () => {
    const { d, cardId, spend, interest, payment } = used();
    const e = (id) => entries(d).find((x) => x.id === id);
    const base = { year: 2026, month: 12, currency: 'UAH', isPaid: true, isQuickExpense: true, addedBy: 'joyce' };
    expect(cardId).toMatch(/^fxw-/);
    expect(e(spend)).toEqual({ ...base, id: spend, categoryId: 'sub', subcategoryId: 'tv', name: 'Netflix', plannedAmount: 25000, actualAmount: 25000, nativePaidAmount: 200000, paidDate: '2026-12-11', paidFromWallet: cardId });
    expect(e(interest)).toMatchObject({ ...base, categoryId: `cat-wallet-${cardId}`, subcategoryId: `sub-interest-${cardId}`, name: 'Mono: juros', paidFromWallet: cardId, cardInterest: true });
    expect(e(payment)).toMatchObject({ ...base, categoryId: `cat-wallet-${cardId}`, name: '→ Mono', actualAmount: 64000, nativePaidAmount: 500000, walletTransferTo: cardId });
    expect(e(payment)).not.toHaveProperty('paidFromWallet');
    const topUp = add(d, { kind: 'topUp', amount: 1000, date: today, name: 'From a friend' });
    expect(topUp.now.owed).toBe(6300);
    expect(entries(d)).toHaveLength(3);
    expect(cards(d)[0].topUps).toEqual([{ id: topUp.added.id, date: today, amount: 100000, note: 'From a friend' }]);
  });

  test('editing the card keeps its movements, renames its category and clears what is null', () => {
    const { d, cardId } = used();
    fc.saveCard(d, { cardId, name: 'Privat', monthlyRatePercent: null }, today);
    expect(cards(d)[0]).toMatchObject({ name: 'Privat', openingBalance: -1000000, creditLimit: 5000000 });
    expect(cards(d)[0]).not.toHaveProperty('monthlyRate');
    expect(d['finance-categories'].state.categories.at(-1)).toMatchObject({ id: `cat-wallet-${cardId}`, name: 'Privat', icon: '💳' });
    expect(d['finance-categories'].state.categories).toHaveLength(3);
    expect(() => fc.saveCard(d, { cardId, currency: 'USD' }, today)).toThrow(/cannot change/);
    expect(fc.saveCard(d, { cardId, startDate: '2026-12-15', startOwed: 12000 }, today).warning).toMatch(/^1 movements/);
    expect(read(d).owed).toBe(7300);
  });

  test('corrections: a new amount keeps the movement\'s own rate; both amounts can be given', () => {
    const { d, spend, payment } = used();
    fc.updateMovement(d, { movementId: payment, amount: 2500 }, { today });
    expect(entries(d).find((x) => x.id === payment)).toMatchObject({ nativePaidAmount: 250000, actualAmount: 32000, plannedAmount: 32000 });
    const r = fc.updateMovement(d, { movementId: spend, amount: 1000, amountBRL: 130, date: '2026-12-12', categoryId: 'home' }, { today });
    expect(r).toMatchObject({ updated: { kind: 'spend', amount: 1000, amountBRL: 130, date: '2026-12-12', categoryId: 'home' }, now: { owed: 8800 } });
    expect(entries(d).find((x) => x.id === spend)).not.toHaveProperty('subcategoryId');
    const { id } = add(d, { kind: 'topUp', amount: 10, date: today }).added;
    expect(fc.updateMovement(d, { movementId: id, amount: 20 }, { today }).updated).toMatchObject({ kind: 'topUp', amount: 20 });
    expect(() => fc.updateMovement(d, { movementId: id, amountBRL: 5 }, { today })).toThrow(InputError);
  });

  test('refuses what the app refuses, and says what to do', () => {
    const { d, cardId, payment } = used();
    expect(() => add(d, { kind: 'interest', amount: 1, date: '2026-12-30' })).toThrow(/future/);
    expect(() => add(d, { kind: 'interest', amount: 1, date: '2026-11-30' })).toThrow(/starts on 2026-12-01/);
    expect(() => add(d, { kind: 'spend', amount: 1, date: today, name: 'x' })).toThrow(/categoryId/);
    expect(() => add(d, { kind: 'payment', amount: 1, date: today, categoryId: 'sub' })).toThrow(/only a spend/);
    expect(() => add(d, { kind: 'payment', amount: 1, date: today }, { rates: null })).toThrow(/give amountBRL/);
    expect(() => add(d, { kind: 'topUp', amount: 1, amountBRL: 1, date: today })).toThrow(/payment/);
    expect(() => fw.updateEntry(d, { entryId: payment, amountBRL: 1 }, { today })).toThrow(/finance_update_foreign_card_movement/);
    expect(() => fc.deleteCard(d, cardId)).toThrow(/has movements/);
    expect(() => fc.saveCard(d, { name: 'New' }, today)).toThrow(/startOwed/);
    const second = fc.saveCard(d, { name: 'Wise', currency: 'USD', startHolds: 50 }, today).added;
    expect(second).toMatchObject({ owed: 0, holds: 50 });
    expect(() => add(d, { kind: 'interest', amount: 1, date: today })).toThrow(/which card/);
    fc.deleteCard(d, second.cardId);
    expect(cards(d)).toHaveLength(1);
  });

  test('exchange rates come from the app\'s source, and are null when it is down', async () => {
    const urls = [];
    const up = createMarket({ fetchJson: async (u) => { urls.push(u); return { rates: { USD: 1, BRL: 5, UAH: 40 } }; } });
    expect(await up.currencyRates(['UAH', 'USD', 'GBP'])).toEqual({ UAH: 0.125, USD: 5 });
    await up.currencyRates(['UAH']);
    expect(urls).toEqual(['https://open.er-api.com/v6/latest/USD']);
    expect(await createMarket({ fetchJson: async () => { throw new Error('down'); } }).currencyRates(['UAH'])).toBeNull();
  });
});
