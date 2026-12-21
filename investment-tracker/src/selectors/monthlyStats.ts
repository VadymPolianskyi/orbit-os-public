import type { AssetClass } from '../types';
import type { MonthlyByClassPoint } from './portfolioSelectors';
import { ALL_CLASSES } from '../utils/classColors';

export interface MonthlyStats {
  /** Σ of every class, every month (deposits minus withdrawals, or income received). */
  net: number;
  /** Σ of the positive class-months (money in / income). */
  inflow: number;
  /** Σ of the negative class-months (money out), as a negative number. */
  outflow: number;
  /** Calendar months from the first to the last row, empty ones included. */
  months: number;
  /** `net` spread over `months`. */
  avgPerMonth: number;
  best: { month: string; net: number } | null;
  worst: { month: string; net: number } | null;
  /** Per class: its total and its share of the absolute total moved. */
  byClass: { cls: AssetClass; total: number; share: number }[];
}

const monthIndex = (m: string) => Number(m.slice(0, 4)) * 12 + Number(m.slice(5, 7));

/** Net of one month's row. */
export const monthNet = (row: MonthlyByClassPoint): number => ALL_CLASSES.reduce((s, c) => s + (row[c] ?? 0), 0);

export function monthlyStats(data: MonthlyByClassPoint[]): MonthlyStats {
  let net = 0;
  let inflow = 0;
  let outflow = 0;
  let best: MonthlyStats['best'] = null;
  let worst: MonthlyStats['worst'] = null;
  const totals = new Map<AssetClass, number>();
  for (const row of data) {
    const n = monthNet(row);
    net += n;
    for (const c of ALL_CLASSES) {
      const v = row[c] ?? 0;
      if (v > 0) inflow += v;
      else if (v < 0) outflow += v;
      if (v !== 0) totals.set(c, (totals.get(c) ?? 0) + v);
    }
    if (!best || n > best.net) best = { month: row.month, net: n };
    if (!worst || n < worst.net) worst = { month: row.month, net: n };
  }
  const months = data.length === 0 ? 0 : monthIndex(data[data.length - 1].month) - monthIndex(data[0].month) + 1;
  const moved = [...totals.values()].reduce((s, v) => s + Math.abs(v), 0);
  const byClass = ALL_CLASSES.filter((c) => totals.has(c))
    .map((cls) => ({ cls, total: totals.get(cls)!, share: moved > 0 ? Math.abs(totals.get(cls)!) / moved : 0 }))
    .sort((a, b) => Math.abs(b.total) - Math.abs(a.total));
  return { net, inflow, outflow, months, avgPerMonth: months > 0 ? net / months : 0, best, worst, byClass };
}

/** The months worth a number printed on the chart: the `count` largest by absolute net. */
export function notableMonths(data: MonthlyByClassPoint[], count = 6): string[] {
  return [...data]
    .sort((a, b) => Math.abs(monthNet(b)) - Math.abs(monthNet(a)))
    .slice(0, count)
    .filter((r) => Math.abs(monthNet(r)) > 0)
    .map((r) => r.month);
}
