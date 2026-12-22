import type { CreditCard, MonthlyEntry } from '../types';
import { monthName } from '../utils/formatters';
import { countableEntries } from './monthSelectors';
import { categorySpend, purchasePlanIds, type YearMonth } from './categorySpend';
import { itemisedFaturas } from './caixinhaSelectors';
import { walletRemainders } from './walletSelectors';
import { getCurrentYearMonth } from '../utils/dateUtils';

export interface CategoryMonthStat {
  categoryId: string;
  planned: number; // centavos — planned board entries' plannedAmount (what was budgeted)
  paidPlanned: number; // centavos — planned board entries actually paid
  avulso: number; // centavos — ad-hoc "Registrar gasto" spending, always already paid
  total: number; // centavos — paidPlanned + avulso, real money out this month for this category
}

export interface SubcategoryMonthStat extends CategoryMonthStat {
  subcategoryId?: string; // undefined = entries with no subcategory set
}

/**
 * Money that actually left the account for one entry — the single rule behind
 * every "real spending" total in this file. Ad-hoc ("Registrar gasto") entries
 * are logged after the fact and always count; a planned-board entry only counts
 * once it's been paid, since an unpaid plan hasn't moved any money yet.
 */
export function realSpend(e: MonthlyEntry): number {
  if (e.isQuickExpense) return e.actualAmount ?? e.plannedAmount;
  return e.isPaid ? (e.actualAmount ?? e.plannedAmount) : 0;
}

/**
 * Per-subcategory planned-vs-actual for one month, split into board (planned)
 * spending vs ad-hoc ("Registrar gasto") spending — the two are tracked
 * completely separately elsewhere in the app (see monthSelectors.ts
 * countableEntries/plannedBoardEntries) but here they're combined so a
 * "where did the money really go" view can show both at once.
 */
export function subcategoryMonthStats(entries: MonthlyEntry[], year: number, month: number): SubcategoryMonthStat[] {
  const monthEntries = countableEntries(entries.filter((e) => e.year === year && e.month === month));
  const byKey = new Map<string, SubcategoryMonthStat>();
  for (const e of monthEntries) {
    const key = `${e.categoryId}::${e.subcategoryId ?? ''}`;
    const cur = byKey.get(key) ?? { categoryId: e.categoryId, subcategoryId: e.subcategoryId, planned: 0, paidPlanned: 0, avulso: 0, total: 0 };
    const amt = realSpend(e); // 0 for a still-unpaid planned entry
    if (e.isQuickExpense) {
      cur.avulso += amt;
    } else {
      cur.planned += e.plannedAmount;
      cur.paidPlanned += amt;
    }
    cur.total += amt;
    byKey.set(key, cur);
  }
  return Array.from(byKey.values());
}

/** Same as subcategoryMonthStats, aggregated up to one row per category. */
export function categoryMonthStats(entries: MonthlyEntry[], year: number, month: number): CategoryMonthStat[] {
  const byCat = new Map<string, CategoryMonthStat>();
  for (const s of subcategoryMonthStats(entries, year, month)) {
    const cur = byCat.get(s.categoryId) ?? { categoryId: s.categoryId, planned: 0, paidPlanned: 0, avulso: 0, total: 0 };
    cur.planned += s.planned;
    cur.paidPlanned += s.paidPlanned;
    cur.avulso += s.avulso;
    cur.total += s.total;
    byCat.set(s.categoryId, cur);
  }
  return Array.from(byCat.values());
}

export interface CategoryTrendRow {
  categoryId: string;
  current: number; // centavos, real total (paidPlanned + avulso)
  previous: number; // centavos, same for the prior month
  delta: number; // current - previous
  deltaPct: number | null; // null when previous === 0 (nothing to compare a % against)
}

/** How each category's real spending moved vs the previous month — sorted by biggest absolute change first. */
export function categoryMonthTrend(entries: MonthlyEntry[], year: number, month: number): CategoryTrendRow[] {
  const prev = month === 1 ? { year: year - 1, month: 12 } : { year, month: month - 1 };
  const curStats = categoryMonthStats(entries, year, month);
  const prevStats = categoryMonthStats(entries, prev.year, prev.month);
  const ids = new Set([...curStats.map((s) => s.categoryId), ...prevStats.map((s) => s.categoryId)]);

  const rows: CategoryTrendRow[] = [];
  for (const id of ids) {
    const current = curStats.find((s) => s.categoryId === id)?.total ?? 0;
    const previous = prevStats.find((s) => s.categoryId === id)?.total ?? 0;
    if (current === 0 && previous === 0) continue;
    rows.push({ categoryId: id, current, previous, delta: current - previous, deltaPct: previous > 0 ? (current - previous) / previous : null });
  }
  return rows.sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));
}

export interface MonthKey {
  year: number;
  month: number;
}

/** The `count` months ending at (year, month) inclusive, oldest → newest. */
export function trailingMonths(year: number, month: number, count: number): MonthKey[] {
  const out: MonthKey[] = [];
  let y = year;
  let m = month;
  for (let i = 0; i < count; i++) {
    out.unshift({ year: y, month: m });
    m -= 1;
    if (m === 0) {
      m = 12;
      y -= 1;
    }
  }
  return out;
}

export interface CategoryMonthPoint extends MonthKey {
  label: string; // 'Jan'
  total: number; // centavos, real spend
}

export interface CategoryPeriodStats {
  categoryId: string;
  /** One point per month of the window, oldest → newest; the last one is the selected month. */
  points: CategoryMonthPoint[];
  current: number; // centavos — selected month
  previous: number; // centavos — month before it (0 when the window is 1 long)
  delta: number;
  deltaPct: number | null; // null when previous === 0 — nothing to compute a % against
  average: number; // centavos per month across the whole window
  max: number; // centavos — biggest single month in the window
  windowTotal: number;
  monthsWithSpending: number; // how many of the window's months had any spending at all
}

/**
 * Per-category real spending across a trailing window of months — the data
 * behind the Insights "Categorias" tab (sparklines, month-over-month deltas,
 * averages). One pass over the entries rather than re-filtering per month,
 * since a 12-month window over a few thousand entries is otherwise 12 full
 * scans. Categories with nothing spent in the whole window are left out
 * entirely; the rest come back sorted by window total, biggest first.
 *
 * Counts by purpose (`categorySpend`): card purchases count in their own
 * category and faturas don't, unlike Resto/Mensal/Anual — so "Restaurantes"
 * includes the dinner paid by card. Must match the category page.
 */
export function categoryPeriodStats(
  entries: MonthlyEntry[],
  year: number,
  month: number,
  monthsBack: number,
  today: YearMonth = getCurrentYearMonth(),
  cards: CreditCard[] = []
): CategoryPeriodStats[] {
  const window = trailingMonths(year, month, monthsBack);
  const slotOf = new Map<string, number>();
  window.forEach((k, i) => slotOf.set(`${k.year}-${k.month}`, i));

  const totalsByCat = new Map<string, number[]>();
  const purchasePlans = purchasePlanIds(entries);
  const walletLeft = walletRemainders(entries);
  const itemised = itemisedFaturas(entries, cards);
  for (const e of entries) {
    const slot = slotOf.get(`${e.year}-${e.month}`);
    if (slot === undefined) continue;
    const amt = categorySpend(e, purchasePlans, today, walletLeft, itemised);
    if (amt === 0) continue;
    let slots = totalsByCat.get(e.categoryId);
    if (!slots) {
      slots = new Array(window.length).fill(0);
      totalsByCat.set(e.categoryId, slots);
    }
    slots[slot] += amt;
  }

  return Array.from(totalsByCat.entries())
    .map(([categoryId, slots]) => {
      const current = slots[slots.length - 1] ?? 0;
      const previous = slots.length > 1 ? slots[slots.length - 2] : 0;
      const windowTotal = slots.reduce((s, v) => s + v, 0);
      return {
        categoryId,
        points: window.map((k, i) => ({ ...k, label: monthName(k.month), total: slots[i] })),
        current,
        previous,
        delta: current - previous,
        deltaPct: previous > 0 ? (current - previous) / previous : null,
        average: Math.round(windowTotal / slots.length),
        max: Math.max(...slots),
        windowTotal,
        monthsWithSpending: slots.filter((v) => v > 0).length,
      };
    })
    .sort((a, b) => b.windowTotal - a.windowTotal);
}
