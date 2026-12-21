import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { yearOverview, yearTotals, categoryYearStats } from './yearOverviewSelectors';
import type { Category, MonthConfig, MonthlyEntry, MonthlySaving } from '../types';

const R = (reais: number) => Math.round(reais * 100);
const TODAY = { year: 2026, month: 11 };

let seq = 0;
function entry(over: Partial<MonthlyEntry> & { month: number }): MonthlyEntry {
  return { id: `e${seq++}`, year: 2026, categoryId: 'casa', name: 'item', plannedAmount: 0, isPaid: false, ...over };
}
const cfg = (month: number, plannedSalary: number, actualSalary?: number): MonthConfig => ({ year: 2026, month, plannedSalary, actualSalary });
const noSaved = Array(12).fill(null);

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 10, 13, 12));
});
afterEach(() => vi.useRealTimers());

describe('yearOverview', () => {
  it('counts neither card charges nor faturas, but does count avulsos', () => {
    // Regression: the old year view summed every entry, so a R$1.000 card
    // purchase and the R$1.000 fatura paying it showed as R$2.000 spent.
    const entries = [
      entry({ month: 3, plannedAmount: R(1000), actualAmount: R(1000), isPaid: true, creditCardId: 'nu' }),
      entry({ month: 3, plannedAmount: R(1000), actualAmount: R(1000), isPaid: true, linkedCreditCardId: 'nu' }),
      entry({ month: 3, plannedAmount: R(500), actualAmount: R(450), isPaid: true }),
      entry({ month: 3, plannedAmount: 0, actualAmount: R(80), isPaid: true, isQuickExpense: true }),
    ];
    const mar = yearOverview(entries, [cfg(3, R(10000), R(10000))], [], 2026, noSaved, TODAY)[2];
    expect(mar.spent).toBe(R(530));
    expect(mar.planned).toBe(R(580));
    expect(mar.phase).toBe('past');
  });

  it('subtracts what was really saved (sync-aware, passed in) from a past month', () => {
    const saved = [...noSaved];
    saved[4] = R(2000);
    const may = yearOverview(
      [entry({ month: 5, plannedAmount: R(3000), actualAmount: R(3000), isPaid: true })],
      [cfg(5, R(10000), R(10000))],
      [{ id: 's', year: 2026, month: 5, goalId: 'g', plannedAmount: R(5000), isPaid: false }],
      2026, saved, TODAY,
    )[4];
    expect(may.saved).toBe(R(2000));
    expect(may.resto).toBe(R(10000 - 3000 - 2000));
  });

  it('a past month with nothing saved counts zero savings, not the plan', () => {
    const jun = yearOverview([], [cfg(6, R(10000), R(10000))], [{ id: 's', year: 2026, month: 6, goalId: 'g', plannedAmount: R(5000), isPaid: false }], 2026, noSaved, TODAY)[5];
    expect(jun.resto).toBe(R(10000));
  });

  it('a future month is the plan', () => {
    const savings: MonthlySaving[] = [{ id: 's', year: 2026, month: 12, goalId: 'g', plannedAmount: R(1000), isPaid: false }];
    const dec = yearOverview([entry({ month: 12, plannedAmount: R(4000) })], [cfg(12, R(10000))], savings, 2026, noSaved, TODAY)[11];
    expect(dec.phase).toBe('future');
    expect(dec.spent).toBe(0);
    expect(dec.resto).toBe(R(10000 - 4000 - 1000));
  });
});

describe('yearTotals', () => {
  it('averages spending over months that have started, not over 12', () => {
    const entries = [1, 2].map((m) => entry({ month: m, plannedAmount: R(1200), actualAmount: R(1200), isPaid: true }));
    const points = yearOverview(entries, [], [], 2026, noSaved, TODAY);
    const t = yearTotals(points, [], [], 2026);
    expect(t.elapsedMonths).toBe(11);
    expect(t.spent).toBe(R(2400));
    expect(Math.round(t.avgSpent)).toBe(Math.round(R(2400) / 11));
    expect(t.peak?.monthNum).toBe(1);
  });
});

describe('categoryYearStats', () => {
  const cats: Category[] = [
    { id: 'casa', name: 'Casa', color: '#3b82f6' },
    { id: 'carro', name: 'Carro', color: '#2563eb' },
    { id: 'lazer', name: 'Lazer', color: '#f59e0b' },
  ];
  const entries = [
    entry({ month: 1, categoryId: 'casa', subcategoryId: 'aluguel', plannedAmount: R(3000), actualAmount: R(3000), isPaid: true }),
    entry({ month: 2, categoryId: 'casa', subcategoryId: 'luz', plannedAmount: R(200), actualAmount: R(250), isPaid: true }),
    entry({ month: 2, categoryId: 'carro', plannedAmount: R(5000) }), // planned, unpaid
    entry({ month: 3, categoryId: 'lazer', plannedAmount: 0, actualAmount: R(100), isPaid: true, isQuickExpense: true }),
  ];

  it('ranks by real spending with shares, monthly split and subcategories', () => {
    const stats = categoryYearStats(entries, cats, 2026, 'real');
    expect(stats.map((s) => s.categoryId)).toEqual(['casa', 'lazer']);
    expect(stats[0].total).toBe(R(3250));
    expect(stats[0].monthly.slice(0, 3)).toEqual([R(3000), R(250), 0]);
    expect(stats[0].subcategories.map((s) => s.subcategoryId)).toEqual(['aluguel', 'luz']);
    expect(stats[0].share).toBeCloseTo(3250 / 3350);
  });

  it('planned mode uses the plan for board entries and keeps avulsos', () => {
    const stats = categoryYearStats(entries, cats, 2026, 'planned');
    expect(stats.map((s) => [s.categoryId, s.total])).toEqual([
      ['carro', R(5000)],
      ['casa', R(3200)],
      ['lazer', R(100)],
    ]);
  });
});
