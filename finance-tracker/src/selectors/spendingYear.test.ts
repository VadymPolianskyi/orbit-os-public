import { describe, it, expect } from 'vitest';
import { peakMonth, risingCategory, spendingYear } from './spendingYear';
import { itemisedFaturas } from './caixinhaSelectors';
import { categoryPeriodStats } from './insightSelectors';
import { categoryTxns } from './categoryDeepDiveSelectors';
import { moneyFlow } from './moneyFlowSelectors';
import { categoryHistory } from './advisorSelectors';
import type { CreditCard, MonthlyEntry } from '../types';

const TODAY = { year: 2026, month: 8 };
let seq = 0;
function paid(month: number, categoryId: string, amount: number, over: Partial<MonthlyEntry> = {}): MonthlyEntry {
  return { id: `e${seq++}`, year: 2026, month, categoryId, name: 'item', plannedAmount: amount, actualAmount: amount, isPaid: true, ...over };
}

describe('spendingYear', () => {
  it('ranks categories and averages over finished months only', () => {
    const y = spendingYear([paid(1, 'casa', 300), paid(2, 'casa', 500), paid(2, 'lazer', 100), paid(8, 'casa', 100)], 2026, TODAY);
    expect(y.basis).toBe('real');
    expect(y.rows.map((r) => [r.categoryId, r.total])).toEqual([['casa', 900], ['lazer', 100]]);
    expect(y.rows[0].share).toBeCloseTo(0.9);
    expect(y.averageMonths).toEqual([0, 1]); // August is still running
    expect(y.average).toBe(450);
  });

  it('counts a card bill only for the part no logged charge explains', () => {
    const cards = [{ id: 'nu', name: 'Nubank', color: '#000', closingDay: 26, dueDay: 4 } as unknown as CreditCard];
    const y = spendingYear(
      [
        paid(3, 'comida', 400, { creditCardId: 'nu', isQuickExpense: true, paidDate: '2026-03-10' }),
        paid(4, 'dividas', 1000, { name: 'Fatura Nubank', paysCardId: 'nu' }),
      ],
      2026,
      TODAY,
      cards,
    );
    expect(y.total).toBe(1000);
    expect(y.rows.map((r) => [r.categoryId, r.total])).toEqual([['dividas', 600], ['comida', 400]]);
  });

  it('shows the plan for a year with nothing spent yet', () => {
    const y = spendingYear([paid(1, 'casa', 300, { year: 2027, isPaid: false, actualAmount: undefined })], 2027, TODAY);
    expect(y.basis).toBe('planned');
    expect(y.total).toBe(300);
  });

  it('keeps an unpaid category in the list, at zero, so it can still be filtered', () => {
    const y = spendingYear([paid(1, 'casa', 300), paid(9, 'viagem', 900, { isPaid: false, actualAmount: undefined })], 2026, TODAY);
    const viagem = y.rows.find((r) => r.categoryId === 'viagem')!;
    expect(viagem.total).toBe(0);
    expect(viagem.plannedMonthly[8]).toBe(900);
  });
});

describe('insights', () => {
  const months = [1, 2, 3, 4, 5, 6];
  const flat = months.map((m) => paid(m, 'casa', 1000));

  it('names the most expensive month and what drove it', () => {
    const y = spendingYear([...flat, paid(5, 'viagem', 600)], 2026, TODAY);
    expect(peakMonth(y)).toEqual({ month: 5, total: 1600, above: 500, driver: { categoryId: 'viagem', above: 500 } });
  });

  it('has no peak in a flat year or a single month', () => {
    expect(peakMonth(spendingYear(flat, 2026, TODAY))).toBeNull();
    expect(peakMonth(spendingYear([flat[0]], 2026, TODAY))).toBeNull();
  });

  it('finds the category growing most, 3 finished months against the 3 before', () => {
    const y = spendingYear([...flat, ...months.map((m) => paid(m, 'comida', m > 3 ? 500 : 200)), paid(8, 'lazer', 9000)], 2026, TODAY);
    expect(risingCategory(y)).toEqual({ categoryId: 'comida', increase: 300, before: 200, now: 500 });
  });

  it('says nothing about growth with under 6 finished months', () => {
    expect(risingCategory(spendingYear(flat.slice(0, 5), 2026, TODAY))).toBeNull();
  });
});

// Regression: a card bill counted in full on top of the purchases logged on that card.
describe('a card bill counts once in every by-purpose view', () => {
  const cards = [{ id: 'nu', name: 'Nubank', color: '#000', closingDay: 26, dueDay: 4 } as unknown as CreditCard];
  const bill = (over: Partial<MonthlyEntry> = {}) => paid(4, 'dividas', 1000, { name: 'Fatura Nubank', paysCardId: 'nu', ...over });
  const purchase = paid(3, 'comida', 400, { creditCardId: 'nu', isQuickExpense: true, paidDate: '2026-03-10' });
  const entries = [purchase, bill()];
  const categories = [{ id: 'dividas', name: 'Dívidas', color: '#f00' }, { id: 'comida', name: 'Comida', color: '#0f0' }];

  it('Insights grid and category page', () => {
    const stats = categoryPeriodStats(entries, 2026, 4, 6, TODAY, cards);
    expect(stats.map((s) => [s.categoryId, s.windowTotal])).toEqual([['dividas', 600], ['comida', 400]]);
    const [tx] = categoryTxns(entries, 'dividas', [{ year: 2026, month: 4 }], TODAY, cards);
    expect([tx.spend, tx.itemised]).toEqual([600, 400]);
  });

  it('money flow, real and planned', () => {
    const input = { entries, monthConfigs: [], monthlySavings: [], goals: [], syncedMonths: {}, categories, subcategories: [], cards };
    expect(moneyFlow(input, { kind: 'year', year: 2026 }, 'real', TODAY).totals.spent).toBe(1000);
    expect(moneyFlow(input, { kind: 'year', year: 2026 }, 'planned', TODAY).totals.spent).toBe(600);
  });

  it('advisor history, plan included', () => {
    const history = categoryHistory({ entries, categories, cards, monthConfigs: [], savings: [], caixinhaNet: 0, today: { ...TODAY, day: 1 } });
    expect(history.find((c) => c.id === 'dividas')!.past.find((m) => m.month === 4)).toMatchObject({ plan: 600, planned: 600 });
  });

  it('two payments of one bill share its purchases', () => {
    const [a, b] = [bill({ plannedAmount: 300, actualAmount: 300 }), bill()];
    const map = itemisedFaturas([purchase, a, b], cards);
    expect([map.get(a.id), map.get(b.id)]).toEqual([300, 100]);
  });
});
