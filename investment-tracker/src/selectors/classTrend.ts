import type { AssetClass, Snapshot, Transaction } from '../types';
import { signedQuantity } from './portfolioSelectors';

/** A point on an asset-class value line. `total: null` = not measured that day — the line breaks there. */
export interface ClassTrendPoint {
  date: string;
  total: number | null;
}

const HELD_EPSILON = 1e-8;
const ZERO_VALUE = 0.01;

/**
 * One asset class's value over time, from the snapshots, read against the
 * transaction log.
 *
 * Snapshot rows only exist for classes worth something that day, and nothing
 * guarantees every class was recorded every day (a rebuild that couldn't price
 * gold simply left Metals out). Taking the class's own rows alone, a line ran
 * straight from Metals' last row (04/10/2025, $1,247) to today's live $0 —
 * fourteen months of a fake slow decline over gold that was in fact held until
 * 02/01/2026 and then sold. So every recorded day (any class) is a point:
 *
 * - a recorded value is used as is — except $0 while the log says something was
 *   held, which is a missed measurement, not a crash to zero;
 * - no row while nothing was held → 0 (that's why the row is missing);
 * - no row while something was held → null: unknown, so the line breaks.
 *
 * Starts at the class's first recorded day or first transaction, whichever is earlier.
 */
export function classTrend(snapshots: Snapshot[], assetClass: AssetClass, transactions: Transaction[]): ClassTrendPoint[] {
  const recorded = new Map<string, number>();
  const allDates = new Set<string>();
  for (const s of snapshots) {
    allDates.add(s.date);
    if (s.assetClass === assetClass) recorded.set(s.date, (recorded.get(s.date) ?? 0) + s.totalValueUSD);
  }
  const txns = transactions
    .filter((t) => t.assetClass === assetClass)
    .sort((a, b) => a.date.localeCompare(b.date));
  if (recorded.size === 0 && txns.length === 0) return [];

  const firstRecorded = [...recorded.keys()].sort()[0];
  const firstTxn = txns[0]?.date;
  const start = [firstRecorded, firstTxn].filter(Boolean).sort()[0]!;
  const dates = [...allDates].filter((d) => d >= start).sort();

  const qty = new Map<string, number>();
  let i = 0;
  const out: ClassTrendPoint[] = [];
  for (const date of dates) {
    for (; i < txns.length && txns[i].date <= date; i++) {
      qty.set(txns[i].assetId, (qty.get(txns[i].assetId) ?? 0) + signedQuantity(txns[i]));
    }
    let held = false;
    for (const q of qty.values()) if (Math.abs(q) > HELD_EPSILON) { held = true; break; }
    const value = recorded.get(date);
    if (value !== undefined && !(held && Math.abs(value) < ZERO_VALUE)) out.push({ date, total: value });
    else out.push({ date, total: held ? null : 0 });
  }
  return out;
}

/** The last day that has a measured value, or null. */
export function lastMeasuredDate(series: ClassTrendPoint[]): string | null {
  for (let k = series.length - 1; k >= 0; k--) if (series[k].total !== null) return series[k].date;
  return null;
}
