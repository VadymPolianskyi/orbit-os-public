import type { MonthlyEntry } from '../types';
import { monthName } from '../utils/formatters';
import { getCurrentYearMonth } from '../utils/dateUtils';
import { normalizeName } from '../utils/normalizeName';

export interface TrendPoint {
  year: number;
  month: number;
  label: string;
  amount: number; // centavos — actual if paid, else planned
  isFuture: boolean; // after the current month — a projection, not history yet
}

const MAX_PAST = 6; // enough real history to show a trend, not just a bare comparison
const MAX_FUTURE = 6; // how far ahead to project planned spending

function toTrendPoints(matches: MonthlyEntry[]): TrendPoint[] {
  const { year: currentYear, month: currentMonth } = getCurrentYearMonth();

  // Aggregate by year+month in case more than one matching entry lands in the
  // same month (e.g. two "Mercado" quick expenses logged the same month).
  const byMonth = new Map<string, { year: number; month: number; amount: number }>();
  for (const e of matches) {
    const key = `${e.year}-${e.month}`;
    if (!byMonth.has(key)) byMonth.set(key, { year: e.year, month: e.month, amount: 0 });
    byMonth.get(key)!.amount += e.actualAmount ?? e.plannedAmount;
  }
  const sorted = Array.from(byMonth.values()).sort((a, b) => a.year - b.year || a.month - b.month);

  const past = sorted.filter((p) => p.year * 12 + p.month <= currentYear * 12 + currentMonth).slice(-MAX_PAST);
  const future = sorted.filter((p) => p.year * 12 + p.month > currentYear * 12 + currentMonth).slice(0, MAX_FUTURE);

  return [...past, ...future].map((p) => ({
    ...p,
    label: `${monthName(p.month)}/${String(p.year).slice(2)}`,
    isFuture: p.year * 12 + p.month > currentYear * 12 + currentMonth,
  }));
}

/** True when this trend has more than one month of REAL (past) history — not just future projections. */
export function hasPastTrend(points: TrendPoint[]): boolean {
  return points.filter((p) => !p.isFuture).length > 1;
}

/** Trend for one specific expense (same name + category) across the months it shows up in. */
export function entryNameTrend(entries: MonthlyEntry[], name: string, categoryId: string): TrendPoint[] {
  const normalized = normalizeName(name);
  const matches = entries.filter((e) => normalizeName(e.name) === normalized && e.categoryId === categoryId);
  return toTrendPoints(matches);
}

/** Trend for a whole category's total spending, month by month. */
export function categoryTrend(entries: MonthlyEntry[], categoryId: string): TrendPoint[] {
  return toTrendPoints(entries.filter((e) => e.categoryId === categoryId));
}

/** Trend for a whole subcategory's total spending, month by month. */
export function subcategoryTrend(entries: MonthlyEntry[], subcategoryId: string): TrendPoint[] {
  return toTrendPoints(entries.filter((e) => e.subcategoryId === subcategoryId));
}
