import { describe, it, expect } from 'vitest';
import { budgetYearTotals, type BudgetMonthRow } from './budgetYear';
import { monthResto } from './monthSelectors';
import type { MonthConfig, MonthlySaving } from '../types';

function row(month: number, salary: number | null): BudgetMonthRow {
  const config = salary === null ? undefined : ({ year: 2999, month, plannedSalary: salary } as MonthConfig);
  const savings = [{ id: `s${month}`, year: 2999, month, goalId: 'g', plannedAmount: 200, isPaid: false } as MonthlySaving];
  return { month, ...monthResto(config, [], savings), paidCount: 0, entryCount: 0 };
}

describe('budgetYearTotals', () => {
  it('leaves months with no salary set out of the left over', () => {
    // Regression: the year total added their planned savings as pure loss, so it
    // read negative while every visible month was positive.
    const totals = budgetYearTotals([row(1, 1000), row(2, null), row(3, null)]);
    expect(totals.resto).toBe(800);
    expect(totals.plannedSavings).toBe(600);
  });

  it('has no left over or received salary when no month has one', () => {
    const totals = budgetYearTotals([row(1, null)]);
    expect(totals.resto).toBeUndefined();
    expect(totals.actualSalary).toBeUndefined();
  });
});
