import type { MonthResto } from './monthSelectors';

/**
 * "Where the salary went" (Insights → Monthly), from real money first.
 *
 * Once salary has been received, the bar starts from what was RECEIVED (not the
 * plan) and only what really left counts as spent or saved. What is planned but
 * not done yet (unpaid lançamentos, savings not made) is its own "still to pay"
 * slice, never mixed into spent or saved. Mixing them made a month look
 * overspent by the whole savings plan before a single real was saved.
 *
 * Before any salary is received the month is a plan: expected salary against
 * planned spending and savings.
 */
export interface SalaryFlow {
  /** true: `salary` is what was received; false: the expected (planned) salary. */
  actual: boolean;
  salary: number;
  /** Paid board spending (real) — or planned spending, before salary arrives. */
  spent: number;
  quick: number;
  /** Really saved — or planned savings, before salary arrives. */
  saved: number;
  /** Put into caixinhas this month (net, when positive). */
  caixinha: number;
  /** Planned spending and savings not done yet (0 in the plan view). */
  due: number;
  /** salary − spent − quick − saved − caixinha − due; negative = the plan doesn't fit. */
  left: number;
  /** Real money out already beyond what was received (0 if within it). */
  overspent: number;
}

export function salaryFlow(r: MonthResto): SalaryFlow {
  const caixinha = Math.max(0, r.caixinhaNet);
  // A fatura a caixinha already held the money for left the account in an earlier month.
  const caixinhaCovered = Math.min(0, r.caixinhaNet);

  if (r.actualSalary === undefined) {
    const spent = Math.max(0, r.planned + caixinhaCovered);
    const left = r.plannedSalary - spent - r.quickSpent - r.plannedSavings - caixinha;
    return { actual: false, salary: r.plannedSalary, spent, quick: r.quickSpent, saved: r.plannedSavings, caixinha, due: 0, left, overspent: 0 };
  }

  const salary = r.actualSalary;
  const spent = Math.max(0, r.paid + caixinhaCovered);
  const saved = r.paidSavings;
  const due = Math.max(0, r.paidOrPlanned - r.paid) + Math.max(0, r.paidOrPlannedSavings - r.paidSavings);
  const out = spent + r.quickSpent + saved + caixinha;
  return {
    actual: true,
    salary,
    spent,
    quick: r.quickSpent,
    saved,
    caixinha,
    due,
    left: salary - out - due,
    overspent: Math.max(0, out - salary),
  };
}
