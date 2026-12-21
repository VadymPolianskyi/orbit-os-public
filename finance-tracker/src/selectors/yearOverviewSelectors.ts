import type { Category, MonthConfig, MonthlyEntry, MonthlySaving } from '../types';
import { monthName } from '../utils/formatters';
import { countableEntries, monthResto } from './monthSelectors';
import { realSpend } from './insightSelectors';

/**
 * Selectors behind Insights → Anual. They follow the same rules as the rest of
 * the app, which the year view's original selectors didn't: card charges and
 * faturas are left out (`countableEntries`, otherwise a card's purchases and its
 * own bill were both counted), ad-hoc spending is included, and "real" means
 * money that actually left (`realSpend`), not the plan.
 */

export type MonthPhase = 'past' | 'current' | 'future';

export interface YearMonthPoint {
  monthNum: number;
  label: string;
  phase: MonthPhase;
  salary: number; // centavos — received, plus what's still due this month
  planned: number; // centavos — planned board + avulsos
  spent: number; // centavos — money that really left (paid board + avulsos)
  saved: number; // centavos — really saved (sync-aware, passed in)
  /** What's left after spending and saving. Past: real. Current: real where
   * settled, plan where not (the Dashboard's "Resto · Real" rule). Future: plan. */
  resto: number;
}

export interface YearTotals {
  salary: number;
  salaryReceived: number;
  planned: number;
  spent: number;
  saved: number;
  plannedSavings: number;
  resto: number;
  /** Months that have started (past + current) — the honest divisor for an average. */
  elapsedMonths: number;
  avgSpent: number;
  peak: YearMonthPoint | null;
}

function phaseOf(year: number, month: number, today: { year: number; month: number }): MonthPhase {
  if (year < today.year || (year === today.year && month < today.month)) return 'past';
  if (year === today.year && month === today.month) return 'current';
  return 'future';
}

/**
 * One point per month of `year`. `savedByMonth[m - 1]` is what was really saved
 * in month m (null = nothing recorded) — computed by the caller with
 * `walletMonthActual`, so money that arrived through the Investment sync counts.
 */
export function yearOverview(
  entries: MonthlyEntry[],
  configs: MonthConfig[],
  savings: MonthlySaving[],
  year: number,
  savedByMonth: (number | null)[],
  today: { year: number; month: number },
  caixinhaNet: (year: number, month: number) => number = () => 0,
): YearMonthPoint[] {
  return Array.from({ length: 12 }, (_, i) => {
    const m = i + 1;
    const monthEntries = entries.filter((e) => e.year === year && e.month === m);
    const config = configs.find((c) => c.year === year && c.month === m);
    const r = monthResto(config, monthEntries, savings.filter((s) => s.year === year && s.month === m), caixinhaNet(year, m));
    const phase = phaseOf(year, m, today);
    const spent = countableEntries(monthEntries).reduce((s, e) => s + realSpend(e), 0);
    const recorded = savedByMonth[i] ?? null;
    const saved = recorded ?? 0;
    // A started month: settled amounts where they exist, plan for what's still
    // open. A past month with nothing saved really saved nothing.
    const savingsPart = recorded !== null || phase === 'past' ? saved : r.plannedSavings;
    const resto =
      phase === 'future'
        ? r.projectedResto
        : r.effectiveSalary - r.paidOrPlanned - r.quickSpent - savingsPart - r.caixinhaNet;
    return {
      monthNum: m,
      label: monthName(m),
      phase,
      salary: r.effectiveSalary,
      planned: r.planned + r.quickSpent,
      spent,
      saved,
      resto,
    };
  });
}

export function yearTotals(points: YearMonthPoint[], configs: MonthConfig[], savings: MonthlySaving[], year: number): YearTotals {
  const started = points.filter((p) => p.phase !== 'future');
  const sum = (f: (p: YearMonthPoint) => number, list = points) => list.reduce((s, p) => s + f(p), 0);
  const spent = sum((p) => p.spent);
  const peak = started.reduce<YearMonthPoint | null>((best, p) => (p.spent > (best?.spent ?? 0) ? p : best), null);
  return {
    salary: sum((p) => p.salary),
    salaryReceived: configs.filter((c) => c.year === year).reduce((s, c) => s + (c.actualSalary ?? 0), 0),
    planned: sum((p) => p.planned),
    spent,
    saved: sum((p) => p.saved),
    plannedSavings: savings.filter((s) => s.year === year).reduce((s, x) => s + x.plannedAmount, 0),
    resto: sum((p) => p.resto),
    elapsedMonths: started.length,
    avgSpent: started.length > 0 ? spent / started.length : 0,
    peak,
  };
}

export interface CategoryYearStat {
  categoryId: string;
  name: string;
  icon?: string;
  color: string;
  total: number; // centavos over the year
  monthly: number[]; // 12 values, centavos
  share: number; // 0-1 of the year's total across all categories
  subcategories: { subcategoryId: string | undefined; total: number }[];
}

/**
 * Every category's spending over `year`, biggest first. `mode` 'real' counts
 * money that actually left (paid board entries + avulsos); 'planned' counts the
 * plan for board entries and avulsos as spent (they have no plan).
 */
export function categoryYearStats(
  entries: MonthlyEntry[],
  categories: Category[],
  year: number,
  mode: 'real' | 'planned',
): CategoryYearStat[] {
  const byCat = new Map<string, { monthly: number[]; subs: Map<string, number> }>();
  for (const e of countableEntries(entries)) {
    if (e.year !== year) continue;
    const amount = mode === 'real' || e.isQuickExpense ? realSpend(e) : e.plannedAmount;
    if (amount === 0) continue;
    const cur = byCat.get(e.categoryId) ?? { monthly: Array(12).fill(0), subs: new Map() };
    cur.monthly[e.month - 1] += amount;
    const subKey = e.subcategoryId ?? '';
    cur.subs.set(subKey, (cur.subs.get(subKey) ?? 0) + amount);
    byCat.set(e.categoryId, cur);
  }
  const grand = [...byCat.values()].reduce((s, c) => s + c.monthly.reduce((a, b) => a + b, 0), 0);
  return categories
    .filter((c) => byCat.has(c.id))
    .map((c) => {
      const { monthly, subs } = byCat.get(c.id)!;
      const total = monthly.reduce((a, b) => a + b, 0);
      return {
        categoryId: c.id,
        name: c.name,
        icon: c.icon,
        color: c.color,
        total,
        monthly,
        share: grand > 0 ? total / grand : 0,
        subcategories: [...subs.entries()]
          .map(([id, t]) => ({ subcategoryId: id || undefined, total: t }))
          .sort((a, b) => b.total - a.total),
      };
    })
    .filter((c) => c.total > 0)
    .sort((a, b) => b.total - a.total);
}
