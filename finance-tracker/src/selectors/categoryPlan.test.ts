import { describe, expect, it } from 'vitest';
import type { CategoryLimit, MonthlyEntry, ShoppingItem } from '../types';
import { categoryPlan, categorySummary, limitFor, limitImpact, limitedLines, nextLimitChange, withLimit, type LimitChange } from './categoryPlan';

const today = { year: 2026, month: 12 };
const set = (...changes: LimitChange[]) => changes.reduce<CategoryLimit[]>(withLimit, []);
const e = (id: string, p: Partial<MonthlyEntry>): MonthlyEntry =>
  ({ id, year: 2026, month: 12, categoryId: 'food', name: id, plannedAmount: 0, isPaid: false, ...p });
const quick = (id: string, amount: number, p: Partial<MonthlyEntry> = {}) =>
  e(id, { plannedAmount: amount, actualAmount: amount, isPaid: true, isQuickExpense: true, ...p });

const categories = [{ id: 'food', name: 'Alimentação', color: '#000' }, { id: 'fun', name: 'Lazer', color: '#111' }];
const subcategories = [{ id: 'market', categoryId: 'food', name: 'Supermercado' }, { id: 'bakery', categoryId: 'food', name: 'Padaria' }];
const plan = (limits: CategoryLimit[], entries: MonthlyEntry[], month = today, items: ShoppingItem[] = []) =>
  categoryPlan({ limits, entries, categories, subcategories, cards: [], items, month, today });
const amountIn = (limits: CategoryLimit[], month: string, sub?: string) => limitFor(limits, 'food', sub, month)?.amount;

describe('which limit is in force', () => {
  it('lasts from its month on, until another one changes it', () => {
    const l = set({ categoryId: 'food', month: '2026-12', amount: 500000 }, { categoryId: 'food', month: '2027-03', amount: 400000 });
    expect(['2026-11', '2026-12', '2027-01', '2027-03', '2028-01'].map((m) => amountIn(l, m))).toEqual([undefined, 500000, 500000, 400000, 400000]);
    expect(nextLimitChange(l, 'food', undefined, '2026-12')?.from).toBe('2027-03');
  });

  it('one for a single month leaves the others alone', () => {
    const l = set({ categoryId: 'food', month: '2026-12', amount: 500000 }, { categoryId: 'food', month: '2027-01', amount: 300000, onlyMonth: true });
    expect(['2026-12', '2027-01', '2027-02'].map((m) => amountIn(l, m))).toEqual([500000, 300000, 500000]);
  });

  it('setting it again replaces it, and "from this month on" also replaces that month\'s exception', () => {
    let l = set({ categoryId: 'food', month: '2026-12', amount: 500000 }, { categoryId: 'food', month: '2026-12', amount: 600000 });
    expect(l).toHaveLength(1);
    l = set({ categoryId: 'food', month: '2026-12', amount: 1, onlyMonth: true }, { categoryId: 'food', month: '2026-12', amount: 700000 });
    expect(l).toHaveLength(1);
    expect(amountIn(l, '2026-12')).toBe(700000);
  });

  it('ending it keeps the past, and leaves no row when there was nothing before', () => {
    const l = withLimit(set({ categoryId: 'food', month: '2026-11', amount: 500000 }), { categoryId: 'food', month: '2026-12', amount: null });
    expect(amountIn(l, '2026-11')).toBe(500000);
    expect(amountIn(l, '2026-12')).toBeNull();
    expect(withLimit(set({ categoryId: 'food', month: '2026-12', amount: 1 }), { categoryId: 'food', month: '2026-12', amount: null })).toEqual([]);
  });

  it('a subcategory has its own', () => {
    const l = set({ categoryId: 'food', subcategoryId: 'market', month: '2026-12', amount: 300000 });
    expect(amountIn(l, '2026-12')).toBeUndefined();
    expect(amountIn(l, '2026-12', 'market')).toBe(300000);
  });
});

describe('the month against the plan', () => {
  const limits = set({ categoryId: 'food', month: '2026-12', amount: 500000 }, { categoryId: 'food', subcategoryId: 'market', month: '2026-12', amount: 100000 });

  it('5.000 planned at most with 2.000 on the board leaves 3.000, before anything is paid', () => {
    const next = { year: 2027, month: 1 };
    const [food] = plan(limits, [e('compras', { ...next, plannedAmount: 200000 })], next).rows;
    expect(food).toMatchObject({ limit: 500000, spent: 0, toPay: 200000, left: 300000, status: 'ok' });
  });

  it('counts spent and still to pay once each, a partial payment included', () => {
    const [food] = plan(limits, [quick('a', 50000), e('bill', { plannedAmount: 200000, actualAmount: 80000 }), e('paid', { plannedAmount: 30000, actualAmount: 20000, isPaid: true })]).rows;
    expect(food).toMatchObject({ spent: 150000, toPay: 120000, left: 230000 });
  });

  it('money back frees the plan again and is not a bill to pay', () => {
    const [food] = plan(limits, [quick('buy', 50000), quick('back', -20000, { refundOf: 'buy' })]).rows;
    expect(food).toMatchObject({ spent: 30000, toPay: 0 });
  });

  it('a subcategory over its own limit is flagged while the category is still fine', () => {
    const p = plan(limits, [quick('a', 120000, { subcategoryId: 'market' })]);
    expect(p.rows[0]).toMatchObject({ status: 'ok', left: 380000 });
    expect(limitedLines(p).map((l) => [l.subcategoryId, l.status])).toEqual([['market', 'over'], [undefined, 'ok']]);
  });

  it('totals: a category planned only through its subcategories counts just those', () => {
    const only = set({ categoryId: 'food', subcategoryId: 'market', month: '2026-12', amount: 100000 });
    const p = plan(only, [quick('a', 120000, { subcategoryId: 'market' }), quick('b', 5000, { subcategoryId: 'bakery' }), quick('c', 7000, { categoryId: 'fun' }), quick('d', 1000, { categoryId: 'gone' })]);
    expect(p).toMatchObject({ limit: 100000, used: 120000, outside: 13000, ifAllUsed: 133000 });
    expect(p).toMatchObject({ spent: 120000, toPay: 0 });
    // Its own line says the same as the totals.
    expect(categorySummary(p.rows[0])).toMatchObject({ limit: 100000, used: 120000, left: -20000, status: 'over' });
  });

  it('the average skips months with nothing logged; the shopping list is shown, never counted', () => {
    const item = { id: 'i', name: 'Arroz', categoryId: 'food', estimate: 4000, priority: 'need', createdAt: '2026-12-01', status: 'open' } as ShoppingItem;
    const past = [quick('o', 100000, { month: 10 }), quick('n', 200000, { month: 11 })];
    const [food] = plan(limits, past, today, [item, { ...item, id: 'j', status: 'bought' }]).rows;
    expect(food).toMatchObject({ average: 150000, used: 0, shopping: 4000, shoppingCount: 1 });
    // From next month, today's month isn't over yet: it stays out of the average.
    expect(plan(limits, [...past, quick('now', 900000)], { year: 2027, month: 1 }).rows[0].average).toBe(150000);
  });
});

describe('limitImpact', () => {
  const limits = set({ categoryId: 'food', month: '2026-12', amount: 500000 }, { categoryId: 'food', subcategoryId: 'market', month: '2026-12', amount: 100000 });
  const impact = (subcategoryId?: string, amount = 60000) =>
    limitImpact({ limits, entries: [quick('a', 50000, { subcategoryId: 'market' })], cards: [], month: today, today, categoryId: 'food', subcategoryId, amount }).map((i) => [i.subcategoryId, i.left]);

  it('says what is left of both plans, and nothing where there is none', () => {
    expect(impact('market')).toEqual([['market', -10000], [undefined, 390000]]);
    expect(impact('bakery')).toEqual([[undefined, 390000]]);
    expect(limitImpact({ limits: [], entries: [], cards: [], month: today, today, categoryId: 'food', amount: 1 })).toEqual([]);
  });
});
