import { useState } from 'react';
import type { AssetDef, Transaction } from '../types';
import { useBenchmarkHistory } from './useBenchmarkHistory';
import { useSegmentReturns } from './useSegmentReturns';
import { SEGMENTS, segmentOf } from '../utils/segmentReturnsFeed';
import { tradeMarkers, type TradeMarker } from '../selectors/tradeMarkers';
import { performanceRows, type PerformanceBase, type PerformanceRow } from '../selectors/benchmarkSelectors';
import { PERFORMANCE_SERIES } from '../utils/performanceSeries';
import { filterByPeriod, type Period } from '../utils/period';

const HIDDEN_KEY = 'investment-performance-hidden';
const BASE_KEY = 'investment-performance-base';

function readBase(): PerformanceBase {
  try {
    return localStorage.getItem(BASE_KEY) === 'beginning' ? 'beginning' : 'period';
  } catch {
    return 'period';
  }
}

function readHidden(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(HIDDEN_KEY) ?? '[]') as string[]);
  } catch {
    return new Set();
  }
}

export interface PerformanceComparison {
  rows: PerformanceRow[];
  /** Buy/sell dots for the visible segment lines, inside the visible window. */
  markers: TradeMarker[];
  /** Chips to show (every series that has, or may still get, data). */
  chips: { id: string; label: string; color: string; kind: 'segment' | 'benchmark' }[];
  /** Lines actually drawn: visible chips with data. */
  lines: { id: string; label: string; color: string; kind: 'segment' | 'benchmark' }[];
  hidden: Set<string>;
  base: PerformanceBase;
  setBase: (b: PerformanceBase) => void;
  /** First date of the visible window, shown in the tooltip when lines are measured from it. */
  fromDate: string | null;
  toggle: (id: string) => void;
  /** State of the build of the user's own lines, so the UI can say why they're missing. */
  segments: { skipped: { label: string; symbols: string[] }[]; estimated: { label: string; symbols: string[] }[]; missing: boolean; loading: boolean; error: string | null; progress: { done: number; total: number } | null; retry: () => void };
  badge: { status: 'live' | 'cached' | 'none'; loading: boolean; updatedAt: number | null; refresh: () => void };
  loading: boolean;
}

/**
 * Everything the "performance vs. benchmarks" chart needs: the user's three
 * segments (crypto, US stocks, B3 stocks) and the three benchmarks as
 * percent-change-since-period-start, with a persisted include/exclude set.
 */
export function usePerformanceComparison(transactions: Transaction[], assets: AssetDef[], period: Period): PerformanceComparison {
  const [hidden, setHidden] = useState<Set<string>>(readHidden);
  const [base, setBaseState] = useState<PerformanceBase>(readBase);
  const setBase = (b: PerformanceBase) => {
    setBaseState(b);
    try {
      localStorage.setItem(BASE_KEY, b);
    } catch {
      // session only
    }
  };
  const seg = useSegmentReturns(transactions, assets);
  // Fixed, explicit calls — the set of benchmarks is a constant, not data.
  const sp = useBenchmarkHistory('^GSPC');
  const ibov = useBenchmarkHistory('^BVSP');
  const btc = useBenchmarkHistory('BTC-USD');
  const benchmarks = { '^GSPC': sp, '^BVSP': ibov, 'BTC-USD': btc } as const;

  const toggle = (id: string) =>
    setHidden((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      try {
        localStorage.setItem(HIDDEN_KEY, JSON.stringify([...next]));
      } catch {
        // not persisted — still applies for this session
      }
      return next;
    });

  // Plain expressions on purpose: the inputs are stable references from the hooks above and the work is a few
  // thousand array steps, so manual memoisation would only fight the React Compiler's own.
  const raw: Record<string, { date: string; value: number }[]> = {};
  for (const s of PERFORMANCE_SERIES) {
    if (s.kind === 'segment') raw[s.id] = seg.series?.[s.segment!] ?? [];
    else raw[s.id] = benchmarks[s.symbol as keyof typeof benchmarks].history.map((p) => ({ date: p.date, value: p.close }));
  }

  const visibleIds = PERFORMANCE_SERIES.filter((s) => !hidden.has(s.id) && raw[s.id].length > 0).map((s) => s.id);
  const allDates = [...new Set(visibleIds.flatMap((id) => raw[id].map((p) => p.date)))].sort().map((date) => ({ date }));
  const fromDate = filterByPeriod(allDates, period)[0]?.date ?? null;
  const rows = performanceRows(Object.fromEntries(visibleIds.map((id) => [id, raw[id]])), fromDate, base);

  const lineIds = new Set(visibleIds);
  const markers = tradeMarkers(transactions, assets, segmentOf, fromDate).filter((m) => lineIds.has(m.segmentId));

  const segmentBuilt = seg.series !== null;
  // A segment's chip stays while it may still get data (first load, or a rebuild in flight — its line is
  // computed after the others); it only disappears once a finished build found nothing to measure.
  const chips = PERFORMANCE_SERIES.filter((s) => s.kind === 'benchmark' || seg.loading || !segmentBuilt || raw[s.id].length > 0);
  const lines = chips.filter((s) => visibleIds.includes(s.id));

  const sources = [seg, sp, ibov, btc];
  const loading = sources.some((s) => s.loading);
  const present = sources.filter((s) => s.status !== 'none');
  const badge = {
    status: (present.length === 0 ? 'none' : sources.every((s) => s.status === 'live') ? 'live' : 'cached') as 'live' | 'cached' | 'none',
    loading,
    updatedAt: present.length > 0 ? Math.min(...present.map((s) => s.updatedAt ?? Infinity)) : null,
    refresh: () => sources.forEach((s) => s.refresh()),
  };
  const segments = {
    skipped: PERFORMANCE_SERIES.filter((x) => x.kind === 'segment' && !hidden.has(x.id) && (seg.skipped?.[x.segment!]?.length ?? 0) > 0).map((x) => ({
      label: x.label,
      symbols: seg.skipped![x.segment!],
    })),
    estimated: PERFORMANCE_SERIES.filter((x) => x.kind === 'segment' && !hidden.has(x.id) && (seg.estimated?.[x.segment!]?.length ?? 0) > 0).map((x) => ({
      label: x.label,
      symbols: seg.estimated![x.segment!],
    })),
    missing: !seg.series || SEGMENTS.every((x) => seg.series![x.id].length === 0),
    loading: seg.loading,
    error: seg.error,
    progress: seg.progress,
    retry: seg.refresh,
  };
  return { rows, markers, chips, lines, hidden, base, setBase, fromDate, toggle, badge, loading, segments };
}
