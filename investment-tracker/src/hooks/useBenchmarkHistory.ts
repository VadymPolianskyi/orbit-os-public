import { useCallback, useEffect, useState } from 'react';
import { yahooHistory, type YahooHistoryPoint } from '../utils/yahoo';
import { binanceDailyHistory, nasdaqDailyHistory } from '../utils/priceHistoryFeeds';
import { getTodayISO } from '../utils/dateUtils';
import { t } from '../i18n';

export interface BenchmarkOption {
  symbol: string;
  label: string;
}

// Passed to yahooHistory as an exact ticker, kind 'equity' — this deliberately
// bypasses the 'crypto' candidate munging in yahooSymbolCandidates (which
// would turn "BTC-USD" into "BTC-USD-USD"): all three of these are already
// exact Yahoo tickers, and 'equity' candidates try the bare symbol first, so
// they resolve on the very first attempt regardless of the underlying asset.
export const BENCHMARK_OPTIONS: BenchmarkOption[] = [
  { symbol: '^GSPC', label: 'S&P 500' }, // i18n-ignore
  { symbol: '^BVSP', label: 'Ibovespa' }, // i18n-ignore
  { symbol: 'BTC-USD', label: 'Bitcoin' }, // i18n-ignore
];

/** Portfolio history starts in late 2023; older benchmark points are never used and only bloat storage. */
const KEEP_FROM = '2023-01-01';
const CACHE_KEY = 'investment-benchmark-cache';
/** A fetch younger than this counts as "live" — the interval below keeps it that way while the tab is open. */
const LIVE_WITHIN_MS = 30 * 60_000;
const REFRESH_MS = 15 * 60_000;
/** Don't refetch on mount when the stored copy is this fresh (a reload shouldn't re-hit a rate-limited feed). */
const SKIP_FETCH_WITHIN_MS = 10 * 60_000;

interface CacheEntry {
  points: YahooHistoryPoint[];
  fetchedAt: number;
}

const memory = new Map<string, CacheEntry>();

function readAll(): Record<string, CacheEntry> {
  try {
    return JSON.parse(localStorage.getItem(CACHE_KEY) ?? '{}') as Record<string, CacheEntry>;
  } catch {
    return {};
  }
}

function readEntry(symbol: string): CacheEntry | null {
  const hit = memory.get(symbol);
  if (hit) return hit;
  const stored = readAll()[symbol];
  if (stored && Array.isArray(stored.points) && stored.points.length > 0) {
    memory.set(symbol, stored);
    return stored;
  }
  return null;
}

function writeEntry(symbol: string, entry: CacheEntry): void {
  memory.set(symbol, entry);
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify({ ...readAll(), [symbol]: entry }));
  } catch {
    // Storage full or unavailable — the in-memory copy still serves this session.
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function trim(points: YahooHistoryPoint[]): YahooHistoryPoint[] {
  return points.filter((p) => p.date >= KEEP_FROM).sort((a, b) => a.date.localeCompare(b.date));
}

async function viaYahoo(symbol: string, attempts: number): Promise<YahooHistoryPoint[] | null> {
  for (let i = 0; i < attempts; i++) {
    const points = await yahooHistory(symbol, '5y', 'equity');
    if (points && points.length > 0) return points;
    if (i < attempts - 1) await sleep(1_500 * (i + 1));
  }
  return null;
}

async function viaBinanceBTC(): Promise<YahooHistoryPoint[] | null> {
  // Binance serves 1000 daily candles per call; ~3.7 years since KEEP_FROM needs a few pages.
  const all: Record<string, number> = {};
  let from = KEEP_FROM;
  for (let page = 0; page < 4; page++) {
    const closes = await binanceDailyHistory('BTC', from);
    if (!closes) break;
    const dates = Object.keys(closes).sort();
    for (const d of dates) all[d] = closes[d];
    const last = dates[dates.length - 1];
    if (last >= getTodayISO() || dates.length < 900) break;
    from = new Date(Date.parse(last) + 86_400_000).toISOString().slice(0, 10);
  }
  const dates = Object.keys(all);
  return dates.length > 0 ? dates.map((date) => ({ date, close: all[date] })) : null;
}

async function viaNasdaq(symbol: string): Promise<YahooHistoryPoint[] | null> {
  const closes = await nasdaqDailyHistory(symbol, KEEP_FROM, getTodayISO());
  return closes ? Object.entries(closes).map(([date, close]) => ({ date, close })) : null;
}

/**
 * Yahoo is the only free source for the indices and is frequently
 * rate-limited from this machine, so each benchmark has a fallback where one
 * exists: Bitcoin from Binance (no key, years of history), the S&P 500 from
 * SPY via Nasdaq (price return, tracks the index closely).
 */
async function fetchBenchmark(symbol: string): Promise<YahooHistoryPoint[] | null> {
  if (symbol === 'BTC-USD') return (await viaBinanceBTC()) ?? (await viaYahoo(symbol, 2));
  if (symbol === '^GSPC') return (await viaYahoo(symbol, 2)) ?? (await viaNasdaq('SPY'));
  return viaYahoo(symbol, 3);
}

export type BenchmarkStatus = 'live' | 'cached' | 'none';

export interface BenchmarkHistoryResult {
  history: YahooHistoryPoint[];
  loading: boolean;
  error: string | null;
  /** `live` = fetched within the last 30 min; `cached` = showing the last copy we managed to get; `none` = nothing yet. */
  status: BenchmarkStatus;
  /** Epoch ms of the data being shown, or null. */
  updatedAt: number | null;
  refresh: () => void;
}

/**
 * Daily closes for one benchmark, persisted per symbol in localStorage so the
 * chart paints from the last known copy immediately instead of sitting empty
 * until a (often rate-limited) network call returns — and keeps showing it if
 * that call fails. `status` says whether what's on screen is fresh.
 */
export function useBenchmarkHistory(symbol: string): BenchmarkHistoryResult {
  const [, bump] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());

  const run = useCallback(async () => {
    if (!symbol) return;
    setLoading(true);
    setError(null);
    try {
      const points = await fetchBenchmark(symbol);
      if (points && points.length > 0) {
        writeEntry(symbol, { points: trim(points), fetchedAt: Date.now() });
      } else {
        setError(t('b-misc2.bmLoad', { symbol }));
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : t('b-misc2.bmFail'));
    } finally {
      setLoading(false);
      setNow(Date.now());
      bump((n) => n + 1);
    }
  }, [symbol]);

  useEffect(() => {
    const entry = readEntry(symbol);
    // Deferred a tick so the state updates inside run() don't happen synchronously in the effect.
    const first = !entry || Date.now() - entry.fetchedAt > SKIP_FETCH_WITHIN_MS ? setTimeout(() => void run(), 0) : null;
    const interval = setInterval(() => void run(), REFRESH_MS);
    return () => {
      if (first) clearTimeout(first);
      clearInterval(interval);
    };
  }, [symbol, run]);

  const entry = readEntry(symbol);
  const status: BenchmarkStatus = !entry ? 'none' : now - entry.fetchedAt < LIVE_WITHIN_MS ? 'live' : 'cached';
  return { history: entry?.points ?? [], loading, error, status, updatedAt: entry?.fetchedAt ?? null, refresh: () => void run() };
}
