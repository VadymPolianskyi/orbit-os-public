import { useCallback, useEffect, useRef, useState } from 'react';
import type { AssetDef, Transaction } from '../types';
import { buildSegmentSeries, SEGMENTS, type SegmentId, type SegmentSeries, type SegmentSkipped } from '../utils/segmentReturnsFeed';
import { t } from '../i18n';

const CACHE_KEY = 'investment-segment-returns';
// 2: total return (dividends/staking income included) and a skipped-symbols list.
// 3: Gate.io / Yahoo / own-trade fallbacks and an estimated-symbols list — older copies listed almost everything as skipped.
const VERSION = 3;
/** The series only changes with a new day's closes or a new transaction, so twice a day is plenty. */
const MAX_AGE_MS = 12 * 3600_000;

interface Stored {
  v: number;
  builtAt: number;
  /** Changes whenever the transaction log does, forcing a rebuild. */
  signature: string;
  series: SegmentSeries;
  skipped: SegmentSkipped;
  estimated: SegmentSkipped;
}

let memory: Stored | null = null;

function read(): Stored | null {
  if (memory) return memory;
  try {
    const parsed = JSON.parse(localStorage.getItem(CACHE_KEY) ?? 'null') as Stored | null;
    if (parsed && parsed.v === VERSION && parsed.series) {
      memory = parsed;
      return parsed;
    }
  } catch {
    // unreadable — rebuilt below
  }
  return null;
}

function write(s: Stored): void {
  memory = s;
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(s));
  } catch {
    // storage full — the in-memory copy still serves this session
  }
}

const signatureOf = (transactions: Transaction[]) =>
  `${transactions.length}:${transactions.reduce((m, t) => (t.date > m ? t.date : m), '')}`;

export interface SegmentReturnsResult {
  series: SegmentSeries | null;
  skipped: SegmentSkipped | null;
  /** Symbols no market lists, drawn between the user's own trade prices. */
  estimated: SegmentSkipped | null;
  loading: boolean;
  progress: { done: number; total: number } | null;
  error: string | null;
  /** `live` = built within the last 12 h from the current transaction log. */
  status: 'live' | 'cached' | 'none';
  updatedAt: number | null;
  refresh: () => void;
}

/**
 * Price-return indices for the user's crypto, US stocks and B3 stocks. Built
 * from daily price histories (a few dozen requests), so the result is stored
 * and reused: the chart shows the last copy at once and rebuilds in the
 * background when it is older than 12 h or the transactions changed.
 */
export function useSegmentReturns(transactions: Transaction[], assets: AssetDef[]): SegmentReturnsResult {
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [partial, setPartial] = useState<Partial<SegmentSeries>>({});
  const running = useRef(false);
  const [, bump] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const signature = signatureOf(transactions);

  const run = useCallback(async () => {
    if (running.current) return; // a rebuild is already in flight; the effect re-running must not stack another
    running.current = true;
    setLoading(true);
    setError(null);
    setPartial({});
    // console.warn (not log) so Vite forwards it to the dev-server log, like the history rebuild does.
    console.warn('[SegmentReturns] start');
    try {
      const { series, skipped, estimated } = await buildSegmentSeries(
        transactions,
        assets,
        (done, total) => setProgress({ done, total }),
        (id: SegmentId, points) => setPartial((p) => ({ ...p, [id]: points }))
      );
      if (SEGMENTS.every((s) => series[s.id].length === 0)) throw new Error('No price history could be loaded');
      write({ v: VERSION, builtAt: Date.now(), signature, series, skipped, estimated });
      console.warn(`[SegmentReturns] done: ${SEGMENTS.map((s) => `${s.id}=${series[s.id].length}`).join(' ')}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : t('b-misc2.perf'));
      console.warn('[SegmentReturns] failed', e);
    } finally {
      running.current = false;
      setLoading(false);
      setProgress(null);
      setNow(Date.now());
      bump((n) => n + 1);
    }
  }, [transactions, assets, signature]);

  useEffect(() => {
    if (transactions.length === 0) return;
    const stored = read();
    const fresh = stored && stored.signature === signature && Date.now() - stored.builtAt < MAX_AGE_MS;
    const timer = fresh ? null : setTimeout(() => void run(), 0);
    return () => {
      if (timer) clearTimeout(timer);
    };
  }, [signature, run, transactions.length]);

  const stored = read();
  const status = !stored ? 'none' : stored.signature === signature && now - stored.builtAt < MAX_AGE_MS ? 'live' : 'cached';
  const series = loading && Object.keys(partial).length > 0 ? ({ ...(stored?.series ?? {}), ...partial } as SegmentSeries) : (stored?.series ?? null);
  return { series, skipped: stored?.skipped ?? null, estimated: stored?.estimated ?? null, loading, progress, error, status, updatedAt: stored?.builtAt ?? null, refresh: () => void run() };
}
