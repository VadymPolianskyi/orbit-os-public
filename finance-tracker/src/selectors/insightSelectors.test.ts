import { describe, it, expect } from 'vitest';
import { trailingMonths, categoryPeriodStats } from './insightSelectors';
import type { MonthlyEntry } from '../types';

// All amounts in centavos, matching the app's storage convention.
const R = (reais: number) => Math.round(reais * 100);

let seq = 0;
function entry(over: Partial<MonthlyEntry> & { year: number; month: number }): MonthlyEntry {
  return {
    id: `e${seq++}`,
    categoryId: 'mercado',
    name: 'item',
    plannedAmount: 0,
    isPaid: false,
    ...over,
  };
}

describe('trailingMonths', () => {
  it('ends at the given month and runs oldest → newest', () => {
    expect(trailingMonths(2026, 5, 3)).toEqual([
      { year: 2026, month: 3 },
      { year: 2026, month: 4 },
      { year: 2026, month: 5 },
    ]);
  });

  it('rolls back across a year boundary', () => {
    expect(trailingMonths(2026, 2, 4)).toEqual([
      { year: 2025, month: 11 },
      { year: 2025, month: 12 },
      { year: 2026, month: 1 },
      { year: 2026, month: 2 },
    ]);
  });
});

describe('categoryPeriodStats', () => {
  // Jan 200 (paid) → Feb 100 (paid) + 60 on the card → Mar 150 (ad-hoc), plus
  // a R$100 parcela in Jan of a purchase made in Dec, and noise that must not
  // count: an unpaid plan, the card's fatura, and months outside the window.
  const entries: MonthlyEntry[] = [
    entry({ year: 2026, month: 1, plannedAmount: R(200), isPaid: true }),
    entry({ year: 2026, month: 2, plannedAmount: R(100), isPaid: true }),
    entry({ year: 2026, month: 2, plannedAmount: R(60), isPaid: false, creditCardId: 'card1' }), // card charge — counts by purpose
    entry({ year: 2026, month: 3, plannedAmount: R(150), isPaid: true, isQuickExpense: true }),
    entry({ year: 2026, month: 3, plannedAmount: R(999), isPaid: false }), // planned, never paid
    entry({ year: 2026, month: 3, plannedAmount: R(800), isPaid: true, linkedCreditCardId: 'card1' }), // fatura
    entry({ year: 2025, month: 12, plannedAmount: R(300), isPaid: true, isQuickExpense: true, creditCardId: 'card1', purchaseInstallmentPlanId: 'p1' }),
    entry({ year: 2026, month: 1, plannedAmount: R(100), isPaid: false, creditCardId: 'card1', installmentPlanId: 'p1' }), // parcela of that purchase
    entry({ year: 2025, month: 11, plannedAmount: R(777), isPaid: true }), // before the window
  ];

  const [stats] = categoryPeriodStats(entries, 2026, 3, 3, { year: 2026, month: 3 });

  it('counts paid plans, ad-hoc and card purchases, parcelas included, ignoring unpaid plans and faturas', () => {
    expect(stats.points.map((p) => p.total)).toEqual([R(300), R(160), R(150)]);
    expect(stats.windowTotal).toBe(R(610));
  });

  it('compares the selected month against the one before it', () => {
    expect(stats.current).toBe(R(150));
    expect(stats.previous).toBe(R(160));
    expect(stats.delta).toBe(-R(10));
    expect(stats.deltaPct).toBeCloseTo(-0.0625);
  });

  it('averages over every month of the window, not just the active ones', () => {
    expect(stats.average).toBe(Math.round(R(610) / 3));
    expect(stats.max).toBe(R(300));
    expect(stats.monthsWithSpending).toBe(3);
  });

  it('does not count a planned card charge in a month that has not started yet', () => {
    const future = [entry({ year: 2026, month: 5, plannedAmount: R(40), isPaid: false, creditCardId: 'card1' })];
    expect(categoryPeriodStats(future, 2026, 5, 3, { year: 2026, month: 3 })).toHaveLength(0);
    expect(categoryPeriodStats(future, 2026, 5, 3, { year: 2026, month: 5 })[0].current).toBe(R(40));
  });

  it('leaves deltaPct null when the previous month had nothing to compare against', () => {
    const [fresh] = categoryPeriodStats([entry({ year: 2026, month: 3, plannedAmount: R(80), isPaid: true })], 2026, 3, 3);
    expect(fresh.previous).toBe(0);
    expect(fresh.deltaPct).toBeNull();
  });

  it('drops categories with no spending anywhere in the window', () => {
    expect(categoryPeriodStats(entries, 2026, 3, 3, { year: 2026, month: 3 })).toHaveLength(1);
    expect(categoryPeriodStats(entries, 2026, 8, 3, { year: 2026, month: 3 })).toHaveLength(0);
  });
});
