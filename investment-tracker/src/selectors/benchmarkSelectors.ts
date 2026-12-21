import type { ValueOverTimePoint } from './portfolioSelectors';
import type { YahooHistoryPoint } from '../utils/yahoo';

export interface BenchmarkComparisonPoint {
  date: string;
  portfolio: number; // rebased to 100 at the first date both series have data for
  benchmark: number; // rebased to 100 at the same date
}

/**
 * Rebases the portfolio's own value-over-time series (from `valueOverTime()`,
 * i.e. daily `Snapshot` totals — sparse/irregular dates, whenever a snapshot
 * happened to be imported) and a benchmark's daily closes to a common start
 * of 100, so "portfolio grew 34%" and "S&P grew 18%" over the same window
 * read directly off the same axis regardless of the portfolio's absolute
 * dollar size.
 *
 * Snapshot dates rarely land on a trading day the benchmark actually has a
 * close for (weekends, holidays, or just an off-cadence import), so each
 * snapshot date is aligned to the benchmark's most recent close ON OR BEFORE
 * it — never a future close, which would leak information the snapshot
 * couldn't have "seen" yet. Snapshot dates that fall before the benchmark
 * history's own first close (i.e. no benchmark data exists yet) are dropped
 * rather than guessed at.
 */
export function portfolioVsBenchmark(
  portfolioHistory: ValueOverTimePoint[],
  benchmarkHistory: YahooHistoryPoint[]
): BenchmarkComparisonPoint[] {
  if (portfolioHistory.length === 0 || benchmarkHistory.length === 0) return [];

  const sortedBenchmark = [...benchmarkHistory].sort((a, b) => a.date.localeCompare(b.date));

  // Two-pointer walk: both inputs are sorted ascending by date, so the
  // "most recent benchmark close on or before this portfolio date" pointer
  // only ever moves forward as we advance through portfolio dates.
  let bIdx = -1;
  const aligned: { date: string; portfolioValue: number; benchmarkClose: number }[] = [];
  for (const p of [...portfolioHistory].sort((a, b) => a.date.localeCompare(b.date))) {
    while (bIdx + 1 < sortedBenchmark.length && sortedBenchmark[bIdx + 1].date <= p.date) {
      bIdx++;
    }
    if (bIdx < 0) continue; // no benchmark close on or before this date yet
    aligned.push({ date: p.date, portfolioValue: p.total, benchmarkClose: sortedBenchmark[bIdx].close });
  }

  if (aligned.length === 0) return [];

  const basePortfolio = aligned[0].portfolioValue;
  const baseBenchmark = aligned[0].benchmarkClose;
  if (basePortfolio <= 0 || baseBenchmark <= 0) return [];

  return aligned.map((p) => ({
    date: p.date,
    portfolio: (p.portfolioValue / basePortfolio) * 100,
    benchmark: (p.benchmarkClose / baseBenchmark) * 100,
  }));
}

export interface PerformanceRow {
  date: string;
  [seriesId: string]: number | string | undefined;
}

export type PerformanceBase = 'period' | 'beginning';

/**
 * Percent change of every series, side by side.
 *
 * `period`: each series is rebased to 0 at its own first point on or after
 * `fromDate`, so lines are comparable *within the window* — but a date's number
 * then depends on which window is selected.
 * `beginning`: each series is rebased once, at the first point of all its data,
 * and the window only crops it — a date shows the same number in every range.
 *
 * Benchmarks have trading days only and segments every calendar day, so a row
 * may lack some series; the chart bridges those gaps.
 */
export function performanceRows(
  series: Record<string, { date: string; value: number }[]>,
  fromDate: string | null,
  base: PerformanceBase = 'period'
): PerformanceRow[] {
  const byDate = new Map<string, PerformanceRow>();
  for (const [id, all] of Object.entries(series)) {
    const valid = all.filter((p) => p.value > 0);
    const windowed = valid.filter((p) => fromDate === null || p.date >= fromDate);
    if (windowed.length === 0) continue;
    const start = base === 'beginning' ? valid[0].value : windowed[0].value;
    for (const p of windowed) {
      const row = byDate.get(p.date) ?? { date: p.date };
      row[id] = (p.value / start - 1) * 100;
      byDate.set(p.date, row);
    }
  }
  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
}
