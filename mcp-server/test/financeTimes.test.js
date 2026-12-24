const { withTimes } = require('../financeTimes');
const fw = require('../financeWrites');

const at = { date: '2026-12-24', time: '14:30' };
const ctx = { today: { year: 2026, month: 12, day: 24 }, people: [] };
const doc = () => ({
  'finance-categories': { state: { categories: [{ id: 'casa', name: 'Casa' }], subcategories: [] }, version: 1 },
  'finance-entries': { state: { monthConfigs: [], entries: [
    { id: 'old', year: 2026, month: 12, categoryId: 'casa', name: 'Old', plannedAmount: 100, actualAmount: 100, isPaid: true, isQuickExpense: true, paidDate: '2026-12-24' },
    { id: 'luz', year: 2026, month: 12, categoryId: 'casa', name: 'Luz', plannedAmount: 100, isPaid: false },
  ] }, version: 2 },
  'finance-caixinhas': { state: { caixinhas: [{ id: 'cx', name: 'Casa', movements: [{ id: 'd', type: 'deposit', date: '2026-12-01', amount: 100 }] }] }, version: 2 },
});
const entries = (d) => d['finance-entries'].state.entries;
const spend = (d, extra) => withTimes(d, (x) => fw.addSpending(x, { name: 'Uber', amountBRL: 10, categoryId: 'casa', date: '2026-12-24', ...extra }, 'vadym', ctx), at);

describe('time of day', () => {
  test('a spending today gets the time now, or the one given; another day has none; the rest is untouched', () => {
    const d = doc();
    spend(d);
    spend(d, { time: '09:00' });
    spend(d, { date: '2026-12-20' });
    expect(entries(d).map((e) => e.paidTime)).toEqual([undefined, undefined, '14:30', '09:00', undefined]);
  });

  test('paying stamps the bill and its caixinha payment; undoing clears it', () => {
    const d = doc();
    withTimes(d, (x) => fw.payEntry(x, { entryId: 'luz', date: '2026-12-24', fromCaixinhas: [{ caixinhaId: 'cx', amountBRL: 1 }] }, ctx), at);
    expect(entries(d)[1].paidTime).toBe('14:30');
    expect(d['finance-caixinhas'].state.caixinhas[0].movements.map((m) => m.time)).toEqual([undefined, '14:30']);
    withTimes(d, (x) => fw.unpayEntry(x, { entryId: 'luz' }, ctx), at);
    expect(entries(d)[1].paidTime).toBeUndefined();
  });

  test('editing sets, clears and re-dates', () => {
    const d = doc();
    const edit = (input) => withTimes(d, (x) => fw.updateEntry(x, { entryId: 'old', ...input }, ctx), at);
    edit({ paidTime: '10:15' });
    expect(entries(d)[0].paidTime).toBe('10:15');
    edit({ name: 'Renamed' });
    expect(entries(d)[0].paidTime).toBe('10:15');
    edit({ paidDate: '2026-12-22' });
    expect(entries(d)[0].paidTime).toBeUndefined();
    edit({ paidTime: '11:00' });
    edit({ paidTime: null });
    expect(entries(d)[0].paidTime).toBeUndefined();
  });
});
