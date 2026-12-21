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
  /** salary − spent − quick − saved − caixinha − wallets − due: still in the account; negative = the plan doesn't fit. */
  left: number;
  /** Sent to someone's wallet this month and not spent by them yet — household money, part of what is left. */
  wallets: { person: string; left: number }[];
  /** left (when positive) + wallets: everything the household still has. */
  totalLeft: number;
  /** Real money out already beyond what was received (0 if within it). */
  overspent: number;
}

export interface WalletLeft {
  person: string;
  left: number;
  /** How much of `left` was logged as one-off spending (the rest as board spending). */
  inQuick: number;
  /** What she earned on her own this month and has not spent: hers to keep, not salary. */
  earnedLeft?: number;
}

export function salaryFlow(r: MonthResto, walletLeft: WalletLeft[] = []): SalaryFlow {
  // Money sent to a wallet and not spent yet counted as money out; take it back out of
  // spending and show it as leftover.
  const walletQuick = walletLeft.reduce((s, w) => s + w.inQuick, 0);
  const walletBoard = walletLeft.reduce((s, w) => s + w.left - w.inQuick, 0);
  const wallets = walletLeft.map(({ person, left, earnedLeft = 0 }) => ({ person, left: left + earnedLeft }));
  const earnedTotal = walletLeft.reduce((s, w) => s + (w.earnedLeft ?? 0), 0);
  const walletTotal = walletQuick + walletBoard;
  r = { ...r, quickSpent: Math.max(0, r.quickSpent - walletQuick) };
  const caixinha = Math.max(0, r.caixinhaNet);
  // A fatura a caixinha already held the money for left the account in an earlier month.
  const caixinhaCovered = Math.min(0, r.caixinhaNet);

  if (r.actualSalary === undefined) {
    const spent = Math.max(0, r.planned - walletBoard + caixinhaCovered);
    const left = r.plannedSalary - spent - r.quickSpent - r.plannedSavings - caixinha - walletTotal;
    return {
      actual: false, salary: r.plannedSalary, spent, quick: r.quickSpent, saved: r.plannedSavings, caixinha, due: 0,
      left, wallets, totalLeft: Math.max(0, left) + walletTotal + earnedTotal, overspent: 0,
    };
  }

  const salary = r.actualSalary;
  const spent = Math.max(0, r.paid - walletBoard + caixinhaCovered);
  const saved = r.paidSavings;
  const due = Math.max(0, r.paidOrPlanned - r.paid) + Math.max(0, r.paidOrPlannedSavings - r.paidSavings);
  const out = spent + r.quickSpent + saved + caixinha + walletTotal;
  return {
    actual: true,
    salary,
    spent,
    quick: r.quickSpent,
    saved,
    caixinha,
    due,
    left: salary - out - due,
    wallets,
    totalLeft: Math.max(0, salary - out - due) + walletTotal + earnedTotal,
    overspent: Math.max(0, out - salary),
  };
}
