import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { financeHubSummary, financeHistory } from './hubSummarySelectors';
import { monthResto } from './monthSelectors';
import type { Category, MonthConfig, MonthlyEntry, MonthlySaving } from '../types';

const R = (reais: number) => Math.round(reais * 100);
const Y = 2026;
const M = 9;
const cats: Category[] = [{ id: 'c1', name: 'Casa', color: '#000' }];

let seq = 0;
const entry = (over: Partial<MonthlyEntry>): MonthlyEntry => ({
  id: `e${seq++}`, year: Y, month: M, categoryId: 'c1', name: 'x', plannedAmount: 0, isPaid: false, ...over,
});

describe('financeHubSummary — the payload the hub Dashboard card shows', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(Y, M - 1, 15, 12)); // 15 Sep 2026, current month
  });
  afterEach(() => vi.useRealTimers());

  it('resto matches the Dashboard (monthResto): a partial salary receipt still counts the rest as expected', () => {
    const config: MonthConfig = { year: Y, month: M, plannedSalary: R(10000), actualSalary: R(4000) };
    const entries = [entry({ plannedAmount: R(3000) }), entry({ plannedAmount: R(500), isQuickExpense: true, isPaid: true })];
    const savings: MonthlySaving[] = [{ id: 's1', year: Y, month: M, goalId: 'g', plannedAmount: R(1000), isPaid: false }];

    const summary = financeHubSummary(entries, [config], cats, savings, Y, M);
    const dashboard = monthResto(config, entries, savings);
    expect(summary.resto).toBe(dashboard.resto);
    expect(summary.resto).toBe(R(10000 - 3000 - 1000 - 500));
  });

  it('overdue/due counts leave out credit-card charges and bills, like DueThisMonth', () => {
    const entries = [
      entry({ plannedAmount: R(100), dueDayOfMonth: 5 }), // overdue, real bill
      entry({ plannedAmount: R(200), dueDayOfMonth: 5, creditCardId: 'card' }), // card charge
      entry({ plannedAmount: R(300), dueDayOfMonth: 5, linkedCreditCardId: 'card' }), // card fatura
      entry({ plannedAmount: R(400), dueDayOfMonth: 25 }), // due later
    ];
    const summary = financeHubSummary(entries, [], cats, [], Y, M);
    expect(summary.overdueCount).toBe(1);
    expect(summary.overdueTotal).toBe(R(100));
    expect(summary.dueCount).toBe(2);
  });

  it('only includes categories with spending this month', () => {
    const entries = [entry({ plannedAmount: R(50), isPaid: true, actualAmount: R(40) })];
    const summary = financeHubSummary(entries, [], [...cats, { id: 'c2', name: 'Outros', color: '#fff' }], [], Y, M);
    expect(summary.byCategory).toEqual([{ id: 'c1', name: 'Casa', icon: undefined, color: '#000', planned: R(50), paid: R(40), outflow: R(40), spentPlanned: R(40), spentUnplanned: 0 }]);
  });

  it('category outflow counts settled amounts, unpaid plans and ad-hoc spending, never card charges', () => {
    const entries = [
      entry({ plannedAmount: R(100), isPaid: true, actualAmount: R(90) }),
      entry({ plannedAmount: R(200) }),
      entry({ plannedAmount: R(30), isQuickExpense: true, isPaid: true }),
      entry({ plannedAmount: R(500), creditCardId: 'card' }),
    ];
    const summary = financeHubSummary(entries, [], cats, [], Y, M);
    expect(summary.byCategory[0].outflow).toBe(R(90 + 200 + 30));
    expect(summary.quickSpent).toBe(R(30));
  });

  it('a category with only ad-hoc spending still shows up', () => {
    const entries = [entry({ plannedAmount: R(30), isQuickExpense: true, isPaid: true })];
    const summary = financeHubSummary(entries, [], cats, [], Y, M);
    expect(summary.byCategory.map((c) => c.id)).toEqual(['c1']);
  });

  it('splits Resto over the days left, today included', () => {
    const config: MonthConfig = { year: Y, month: M, plannedSalary: R(1600) };
    const summary = financeHubSummary([], [config], cats, [], Y, M);
    expect(summary.daysRemaining).toBe(16); // 15..30 Sep
    expect(summary.dailyBudget).toBe(R(100));
  });

  it('a month that is not the current one has no days left', () => {
    const summary = financeHubSummary([], [], cats, [], Y, M - 1);
    expect(summary.daysRemaining).toBe(0);
    expect(summary.dailyBudget).toBe(0);
  });
});

describe('financeHistory — earned vs. spent, six months', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 1, 10, 12)); // 10 Feb 2026
  });
  afterEach(() => vi.useRealTimers());

  it('covers the six months ending now, oldest first, across the year boundary', () => {
    const points = financeHistory([], [], 2026, 2);
    expect(points.map((p) => `${p.year}-${p.month}`)).toEqual(['2025-9', '2025-10', '2025-11', '2025-12', '2026-1', '2026-2']);
  });

  it('income is the salary received; spent is paid entries plus ad-hoc spending, card charges left out', () => {
    const configs: MonthConfig[] = [{ year: 2026, month: 1, plannedSalary: R(5000), actualSalary: R(4800) }];
    const entries = [
      entry({ year: 2026, month: 1, plannedAmount: R(1000), isPaid: true, actualAmount: R(900) }),
      entry({ year: 2026, month: 1, plannedAmount: R(700) }), // unpaid: not spent
      entry({ year: 2026, month: 1, plannedAmount: R(50), isQuickExpense: true, isPaid: true }),
      entry({ year: 2026, month: 1, plannedAmount: R(300), isPaid: true, creditCardId: 'card' }),
    ];
    const jan = financeHistory(entries, configs, 2026, 2).find((p) => p.month === 1)!;
    expect(jan.income).toBe(R(4800)); // January is over: what arrived is final
    expect(jan.spent).toBe(R(950));
  });
});
