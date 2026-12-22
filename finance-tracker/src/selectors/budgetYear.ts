import type { MonthResto } from './monthSelectors';

export interface BudgetMonthRow extends MonthResto {
  month: number;
  paidCount: number;
  entryCount: number;
}

export interface BudgetYearTotals {
  plannedSalary: number;
  /** undefined until some salary was received this year. */
  actualSalary: number | undefined;
  planned: number;
  spent: number;
  quickSpent: number;
  plannedSavings: number;
  paidSavings: number;
  /** Sum of the Resto of the months that have a salary; undefined when none has. */
  resto: number | undefined;
  paidCount: number;
  entryCount: number;
}

/**
 * The year line of the Orçamento list: the sum of what its month rows show. A month with no
 * salary set shows no Resto, so it stays out of the total too: counted, its plan would be a
 * loss (a year with salary set only for its first months read deeply negative).
 */
export function budgetYearTotals(rows: BudgetMonthRow[]): BudgetYearTotals {
  const sum = (f: (r: BudgetMonthRow) => number, list = rows) => list.reduce((s, r) => s + f(r), 0);
  const withSalary = rows.filter((r) => r.hasSalary);
  return {
    plannedSalary: sum((r) => r.plannedSalary),
    actualSalary: rows.some((r) => r.actualSalary !== undefined) ? sum((r) => r.actualSalary ?? 0) : undefined,
    planned: sum((r) => r.planned),
    spent: sum((r) => r.paid + r.quickSpent),
    quickSpent: sum((r) => r.quickSpent),
    plannedSavings: sum((r) => r.plannedSavings),
    paidSavings: sum((r) => r.paidSavings),
    resto: withSalary.length > 0 ? sum((r) => r.resto, withSalary) : undefined,
    paidCount: sum((r) => r.paidCount),
    entryCount: sum((r) => r.entryCount),
  };
}
