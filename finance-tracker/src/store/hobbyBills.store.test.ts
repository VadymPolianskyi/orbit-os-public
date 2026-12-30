// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useCategoryStore } from './categoryStore';
import { useFinancialStore } from './financialStore';
import { useTemplateStore } from './templateStore';
import { billsForGoals, orderSchedule, removeHobbyBill, saveHobbyBill, type BillOrder } from './hobbyBills';

const ME = { id: 'p1', name: 'Ana' };
const order = (change: Partial<BillOrder> = {}): BillOrder => ({
  id: 'hobby-c1', name: 'Chess: club', amount: 200, every: 'month', from: '2027-03', since: '2027-03', payDay: 10, categoryId: 'fun', ...change,
});
const save = (change: Partial<BillOrder> = {}) => saveHobbyBill(order(change), ME);
const template = () => useTemplateStore.getState().templates.find((x) => x.id === 'hobby-c1')!;
const entries = () => useFinancialStore.getState().entries.filter((e) => e.templateId === 'hobby-c1');
const open = (year: number, month: number) =>
  useFinancialStore.getState().generateFromTemplates(year, month, useTemplateStore.getState().getTemplatesForMonth(year, month));
const billed = (from: number, to: number) => {
  const out: string[] = [];
  for (let y = from; y <= to; y++) for (let m = 1; m <= 12; m++) if (useTemplateStore.getState().getTemplatesForMonth(y, m).some((x) => x.id === 'hobby-c1')) out.push(`${y}-${m}`);
  return out;
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2027, 2, 15)); // 15 March 2027
  localStorage.clear();
  useTemplateStore.setState(useTemplateStore.getInitialState(), true);
  useFinancialStore.setState(useFinancialStore.getInitialState(), true);
  useCategoryStore.setState({ categories: [{ id: 'fun', name: 'Lazer', color: '#000' }], subcategories: [] });
});
afterEach(() => vi.useRealTimers());

describe('a payment made by a hobby', () => {
  it('is a recurring payment like any other, with this month in the budget at once', () => {
    expect(save()).toBeNull();
    expect(template()).toMatchObject({ name: 'Chess: club', plannedAmount: 20000, dueDayOfMonth: 10, isRecurring: true, categoryId: 'fun' });
    expect(entries()).toMatchObject([{ year: 2027, month: 3, plannedAmount: 20000, isPaid: false, dueDayOfMonth: 10 }]);
    expect(billed(2026, 2028)[0]).toBe('2027-3');
    expect(billed(2026, 2028)).toHaveLength(22);
  });

  it('sent twice, stays one payment with one bill', () => {
    save();
    const before = JSON.stringify([template(), entries()]);
    save();
    expect(JSON.stringify([template(), entries()])).toBe(before);
    expect(useTemplateStore.getState().templates).toHaveLength(1);
  });

  it.each<[Partial<BillOrder>, string[]]>([
    [{ every: 'once', from: '2027-06' }, ['2027-6']],
    [{ every: 'quarter', until: '2027-12' }, ['2027-3', '2027-6', '2027-9', '2027-12']],
    [{ every: 'half', until: '2028-03' }, ['2027-3', '2027-9', '2028-3']],
    [{ every: 'year', from: '2027-05', until: '2029-02' }, ['2027-5', '2028-5']],
    [{ until: '2027-04' }, ['2027-3', '2027-4']],
    [{ from: '2027-11', until: '2028-01' }, ['2027-11', '2027-12', '2028-1']],
    // Began before it was added: only from then on, still on its own months.
    [{ every: 'quarter', from: '2026-08', until: '2027-12' }, ['2027-5', '2027-8', '2027-11']],
  ])('bills the months of %j', (change, months) => {
    expect(save(change)).toBeNull();
    expect(billed(2025, 2030)).toEqual(months);
  });

  it('a new price leaves past and paid months alone', () => {
    save();
    useFinancialStore.setState((s) => ({ entries: s.entries.map((e) => ({ ...e, isPaid: true, actualAmount: 20000 })) }));
    vi.setSystemTime(new Date(2027, 4, 2)); // May: April was never paid
    open(2027, 4);
    open(2027, 5);
    open(2027, 6);
    save({ amount: 250 });
    expect(entries().map((e) => [e.month, e.plannedAmount, e.isPaid])).toEqual([[3, 20000, true], [4, 20000, false], [5, 25000, false], [6, 25000, false]]);
    save({ amount: 300 });
    expect(entries().map((e) => e.plannedAmount)).toEqual([20000, 20000, 30000, 30000]);
  });

  it('never loses a month already paid, whatever the new period says', () => {
    save();
    useFinancialStore.setState((s) => ({ entries: s.entries.map((e) => ({ ...e, isPaid: true, actualAmount: 20000 })) }));
    expect(save({ from: '2027-08' })).toBeNull();
    expect(entries()).toMatchObject([{ month: 3, isPaid: true, actualAmount: 20000 }]);
    expect(billed(2026, 2027)).toEqual(['2027-3', '2027-8', '2027-9', '2027-10', '2027-11', '2027-12']);
    expect(save({ from: '2028-02' })).toBeNull();
    expect(entries()).toHaveLength(1);
    expect(billed(2026, 2028).slice(0, 2)).toEqual(['2027-3', '2028-2']);
    expect(save({ until: '2027-02' })).toBeNull(); // over before it started: only what was paid
    expect(billed(2026, 2029)).toEqual(['2027-3']);
  });

  it('keeps what was set here: a month skipped by hand and the subcategory', () => {
    save();
    useTemplateStore.getState().updateTemplate('hobby-c1', { subcategoryId: 'sub' });
    useTemplateStore.getState().addSkippedMonth('hobby-c1', 2027, 7);
    save({ name: 'Chess: new club' });
    expect(template()).toMatchObject({ name: 'Chess: new club', subcategoryId: 'sub' });
    expect(billed(2027, 2027)).not.toContain('2027-7');
  });

  it('paid each time: counted from the calendar, a new price from this month on', () => {
    expect(save({ every: 'session', amount: 50 })).toBe('days');
    expect(save({ every: 'session', amount: 50, weekdays: [1, 3] })).toBeNull();
    expect(entries()[0].plannedAmount).toBe(10 * 5000); // March 2027: 5 Mondays, 5 Wednesdays
    vi.setSystemTime(new Date(2027, 3, 1));
    open(2027, 4);
    save({ every: 'session', amount: 60, weekdays: [1, 3] });
    expect(entries().map((e) => e.plannedAmount)).toEqual([50000, 8 * 6000]);
    expect(template().lessons!.people).toEqual([{ personId: 'p1', name: 'Ana', weekdays: [1, 3] }]);
  });

  it('refuses what it cannot bill, and changes nothing', () => {
    expect(save({ categoryId: 'gone' })).toBe('category');
    expect(save({ amount: 0 })).toBe('invalid');
    expect(save({ amount: Number.NaN })).toBe('invalid');
    expect(save({ id: 'rent' })).toBe('invalid'); // only payments a hobby made
    expect(save({ every: 'daily' as 'month' })).toBe('invalid');
    expect(save({ every: 'once', from: '2027-01' })).toBe('period');
    expect(saveHobbyBill(null, ME)).toBe('invalid');
    expect(useTemplateStore.getState().templates).toEqual([]);
    expect(orderSchedule(order({ until: '2027-01' }), [])).toBeNull();
  });

  it('removed: bills still to pay go, paid ones stay as they were', () => {
    save();
    useFinancialStore.setState((s) => ({ entries: s.entries.map((e) => ({ ...e, isPaid: true, actualAmount: 20000 })) }));
    open(2027, 4);
    useTemplateStore.setState((s) => ({ templates: [...s.templates, { ...template(), id: 'rent', name: 'Rent' }] }));
    open(2027, 4);
    expect(removeHobbyBill('rent')).toBe('invalid');
    expect(removeHobbyBill('hobby-c1')).toBeNull();
    expect(removeHobbyBill('hobby-c1')).toBeNull();
    expect(useFinancialStore.getState().entries.map((e) => [e.name, e.month, e.isPaid])).toEqual([['Chess: club', 3, true], ['Rent', 4, false]]);
    expect(useTemplateStore.getState().templates.map((x) => x.id)).toEqual(['rent']);
  });
});

describe('what Goals is told', () => {
  const told = () => billsForGoals(useTemplateStore.getState().templates, useFinancialStore.getState().entries, useCategoryStore.getState().categories);

  it('amounts in reais for the months it bills, and whether this month is paid', () => {
    save({ every: 'quarter' });
    expect(told().categories).toEqual([{ id: 'fun', name: 'Lazer' }]);
    expect(told().bills).toMatchObject([
      { id: 'hobby-c1', name: 'Chess: club', amount: 200, payDay: 10, once: false, paidThisMonth: false, amounts: { '2027-03': 200, '2027-06': 200, '2027-09': 200, '2027-12': 200, '2028-03': 200 } },
    ]);
    useFinancialStore.setState((s) => ({ entries: s.entries.map((e) => ({ ...e, isPaid: true })) }));
    expect(told().bills[0].paidThisMonth).toBe(true);
  });

  it('a payment saved without its lists of months does not break it', () => {
    useTemplateStore.setState({ templates: [{ id: 'old', name: 'Old', categoryId: 'fun', plannedAmount: 100, isRecurring: true } as never] });
    expect(told().bills).toMatchObject([{ id: 'old', amount: 1, once: false }]);
    expect(Object.keys(told().bills[0].amounts)).toHaveLength(13);
  });

  it('leaves out the bills that pay a card', () => {
    save();
    useTemplateStore.setState((s) => ({ templates: [...s.templates, { ...template(), id: 'f', paysCardId: 'nu' }, { ...template(), id: 'g', linkedCreditCardId: 'nu' }] }));
    expect(told().bills.map((b) => b.id)).toEqual(['hobby-c1']);
  });
});
