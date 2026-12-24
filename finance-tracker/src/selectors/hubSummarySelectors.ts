import type { Category, MonthConfig, MonthlyEntry, MonthlySaving } from '../types';
import { totalPlanned, totalPaid, overdueEntries, dueThisMonth, countableEntries, monthResto, totalRealizedOrPlanned, quickSpentTotal, isMonthOver } from './monthSelectors';
import { realizedSavings } from './goalProgressSelectors';

export interface FinanceHubSummary {
  year: number;
  month: number;
  salary: number;
  planned: number;
  paid: number;
  resto: number;
  /** Planned savings this month. */
  savingsTotal: number;
  /** Salary actually received so far this month (receipts), centavos. */
  received: number;
  /** Net really saved this month (Investment sync + log), centavos. */
  savingsReal: number;
  /**
   * Net moved into caixinhas this month (guardado − resgatado − faturas paid from them).
   * Negative = a caixinha paid for part of this month's spending.
   */
  caixinhaNet: number;
  overdueCount: number;
  overdueTotal: number;
  dueCount: number;
  /**
   * Per category: `planned`/`paid` are the planned board's figures; `outflow` is what the
   * month takes from the category in all (settled amount where paid, plan where not, plus
   * ad-hoc "Registrar gasto" spending) — the hub's "where the money goes" chart.
   */
  byCategory: { id: string; name: string; icon?: string; color: string; planned: number; paid: number; outflow: number; spentPlanned: number; spentUnplanned: number }[];
  /** Ad-hoc spending logged this month (also inside each category's `outflow`). */
  quickSpent: number;
  /** Days left in the month counting today, and Resto split over them. */
  daysRemaining: number;
  dailyBudget: number;
  /** Received vs. spent vs. saved for this month and the five before it, oldest first. */
  history: FinanceMonthPoint[];
}

export interface FinanceMonthPoint {
  year: number;
  month: number; // 1-based
  income: number; // centavos — salary actually received (receipts); a past month with none recorded counts its plan
  expectedIncome: number; // centavos — received + still expected (the month's whole salary)
  spent: number; // centavos — paid board entries + ad-hoc spending (card charges excluded, like every total)
  saved: number; // centavos — net really saved (Investment sync + log)
  inProgress: boolean; // the month isn't over yet, so every figure can still grow
}

/** Settled-or-planned outflow of one set of entries, ad-hoc spending included. */
function outflowOf(entries: MonthlyEntry[]): number {
  return totalRealizedOrPlanned(entries) + quickSpentTotal(entries);
}

/** Salary actually received in a month; a past month with no receipt recorded counts its plan. */
function receivedSalary(config: MonthConfig | undefined, year: number, month: number): number {
  if (config?.actualSalary !== undefined) return config.actualSalary;
  return isMonthOver(year, month) ? config?.plannedSalary ?? 0 : 0;
}

/**
 * Received vs. spent vs. saved for the `count` months ending at (year, month), oldest first.
 * `savings` must be resolved (resolveMonthSavings) so synced wallets count.
 */
export function financeHistory(
  entries: MonthlyEntry[],
  monthConfigs: MonthConfig[],
  year: number,
  month: number,
  count = 6,
  savings: MonthlySaving[] = []
): FinanceMonthPoint[] {
  const points: FinanceMonthPoint[] = [];
  for (let i = count - 1; i >= 0; i--) {
    const d = new Date(year, month - 1 - i, 1);
    const y = d.getFullYear();
    const m = d.getMonth() + 1;
    const monthEntries = entries.filter((e) => e.year === y && e.month === m);
    const config = monthConfigs.find((c) => c.year === y && c.month === m);
    points.push({
      year: y,
      month: m,
      income: receivedSalary(config, y, m),
      expectedIncome: monthResto(config, monthEntries, []).effectiveSalary,
      spent: totalPaid(monthEntries) + quickSpentTotal(monthEntries),
      saved: realizedSavings(savings, y, m),
      inProgress: !isMonthOver(y, m),
    });
  }
  return points;
}

/**
 * The 'summary' payload ParentBridge pushes to the hub's Dashboard card. Pure
 * so it can be tested, and built from the same selectors the Dashboard itself
 * uses — `resto` is monthResto()'s (partial salary receipts, ad-hoc spending
 * and paid-vs-planned all handled identically), and overdue/due skip
 * credit-card charges and faturas exactly like DueThisMonth does by default.
 */
export function financeHubSummary(
  entries: MonthlyEntry[],
  monthConfigs: MonthConfig[],
  categories: Category[],
  monthlySavings: MonthlySaving[],
  year: number,
  month: number,
  /** This month's caixinha flow (`caixinhaFlowByMonth()`), so `resto` matches the Dashboard. */
  caixinha: { net: number; deposited?: number; withdrawn?: number; paidFromCaixinha?: number } = { net: 0 }
): FinanceHubSummary {
  const caixinhaNet = caixinha.net;
  const monthEntries = entries.filter((e) => e.year === year && e.month === month);
  const config = monthConfigs.find((c) => c.year === year && c.month === month);
  const planned = totalPlanned(monthEntries);
  const paid = totalPaid(monthEntries);
  const actionable = countableEntries(monthEntries);
  const overdue = overdueEntries(actionable, year, month);
  const due = dueThisMonth(actionable, year, month);
  const monthSavings = monthlySavings.filter((s) => s.year === year && s.month === month);
  const savingsTotal = monthSavings.reduce((sum, s) => sum + s.plannedAmount, 0);
  // Same income figure the Dashboard uses: received so far plus what's still
  // expected this month. `actualSalary ?? plannedSalary` showed R$ 0 whenever
  // an actualSalary of 0 was stored before any receipt landed.
  const { resto, effectiveSalary: salary, quickSpent } = monthResto(config, monthEntries, monthSavings, caixinhaNet);
  const daysInMonth = new Date(year, month, 0).getDate();
  const now = new Date();
  const isCurrent = now.getFullYear() === year && now.getMonth() + 1 === month;
  const daysRemaining = isCurrent ? daysInMonth - now.getDate() + 1 : 0;

  const byCategory = categories
    .map((cat) => {
      const catEntries = monthEntries.filter((e) => e.categoryId === cat.id);
      const spent = totalPaid(catEntries);
      const quick = quickSpentTotal(catEntries);
      // Estornos can outweigh the category's one-offs: the rest comes off what was planned.
      // The hub draws these as parts of a chart, so never below zero.
      return {
        id: cat.id,
        name: cat.name,
        icon: cat.icon,
        color: cat.color,
        planned: totalPlanned(catEntries),
        paid: spent,
        outflow: Math.max(0, outflowOf(catEntries)),
        spentPlanned: Math.max(0, spent + Math.min(0, quick)),
        spentUnplanned: Math.max(0, quick),
      };
    })
    .filter((c) => c.planned > 0 || c.outflow > 0 || c.spentUnplanned > 0);

  return {
    year,
    month,
    salary,
    planned,
    paid,
    resto,
    savingsTotal,
    received: receivedSalary(config, year, month),
    savingsReal: realizedSavings(monthlySavings, year, month),
    caixinhaNet: (caixinha.deposited ?? 0) - (caixinha.withdrawn ?? 0) - (caixinha.paidFromCaixinha ?? 0),
    overdueCount: overdue.length,
    overdueTotal: overdue.reduce((s, e) => s + e.plannedAmount, 0),
    dueCount: due.length,
    byCategory,
    quickSpent,
    daysRemaining,
    dailyBudget: daysRemaining > 0 ? Math.round(resto / daysRemaining) : 0,
    history: financeHistory(entries, monthConfigs, year, month, 6, monthlySavings),
  };
}
