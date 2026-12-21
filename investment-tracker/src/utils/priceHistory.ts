import { yahooChart, type PriceKind } from './yahoo';
import { getTodayISO } from './dateUtils';
import { daysBetween } from './dateUtils';

/** Month-end closes for one ticker, oldest first, in the ticker's own currency. */
export interface PriceSeries {
  currency: string;
  /** [ISO date, close] pairs — compact on purpose, this is cached in localStorage. */
  points: [string, number][];
}

export type PriceHistoryMap = Record<string, PriceSeries | null>;

// Versioned: bumping it discards entries cached under the old ticker-resolution
// rules, so symbols previously recorded as "missing" get another chance.
const CACHE_KEY = 'investment-price-history-v4';
// Month-end closes for past months never change, so this only needs to be
// fresh enough to pick up the current month and newly-held tickers.
const TTL_DAYS = 7;

interface CacheEntry {
  fetchedAt: string;
  currency?: string;
  points?: [string, number][];
  /** Ticker has no Yahoo listing — cached too, so it isn't retried on every load. */
  missing?: boolean;
}

function readCache(): Record<string, CacheEntry> {
  try {
    return JSON.parse(localStorage.getItem(CACHE_KEY) ?? '{}');
  } catch {
    return {};
  }
}

function writeCache(cache: Record<string, CacheEntry>): void {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(cache));
  } catch {
    // quota — not worth failing a render over
  }
}

function isFresh(entry: CacheEntry | undefined): boolean {
  return !!entry && daysBetween(entry.fetchedAt, getTodayISO()) < TTL_DAYS;
}

/**
 * Monthly close history for `symbol`, cached in localStorage. Returns null for
 * anything Yahoo doesn't list — Tesouro Direto bonds and Brazilian funds have
 * no ticker, and callers fall back to the prices in the transaction log.
 */
export async function fetchPriceSeries(symbol: string, kind: PriceKind = 'equity'): Promise<PriceSeries | null> {
  const cache = readCache();
  // Namespaced: the same string means different things per kind, so a crypto
  // series must never be served from an equity lookup or vice versa.
  const key = `${kind}:${symbol}`;
  const cached = cache[key];
  if (isFresh(cached)) {
    return cached.missing || !cached.points ? null : { currency: cached.currency ?? 'USD', points: cached.points };
  }

  const result = await yahooChart(symbol, '?range=10y&interval=1mo', kind);
  const timestamps = result?.timestamp ?? [];
  const closes = result?.indicators?.quote?.[0]?.close ?? [];
  const currency = result?.meta?.currency;

  if (!result || timestamps.length === 0 || !currency) {
    // Network failure and "no such ticker" are indistinguishable here; caching
    // it as missing is fine either way since the TTL retries in a week.
    cache[key] = { fetchedAt: getTodayISO(), missing: true };
    writeCache(cache);
    return null;
  }

  const points: [string, number][] = [];
  for (let i = 0; i < timestamps.length; i++) {
    const close = closes[i];
    if (typeof close !== 'number') continue;
    points.push([new Date(timestamps[i] * 1000).toISOString().slice(0, 10), close]);
  }

  cache[key] = { fetchedAt: getTodayISO(), currency, points };
  writeCache(cache);
  return { currency, points };
}

/** Latest close at or before `date`, or undefined if the series starts later. */
export function closeAtOrBefore(series: PriceSeries, date: string): number | undefined {
  let close: number | undefined;
  for (const [pointDate, value] of series.points) {
    if (pointDate <= date) close = value;
    else break;
  }
  return close;
}

/** Last day of the month of an ISO date. */
function monthEndOf(dateISO: string): string {
  const [y, m] = dateISO.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
}

/**
 * Estimated close on `date` from a monthly series, without looking ahead.
 *
 * Yahoo dates a monthly bar at the first of the month, but its close is the
 * month's LAST close (or the latest price, for the month still running).
 * `closeAtOrBefore` reads "2026-01-01 → 58.2" as known on 1 January, so a
 * valuation on 4 January already contained all of January's move — harmless at
 * year ends, but the per-flow valuations of `linkedReturn` turned it into fake
 * "+5% in four days" stretches. Here each bar is placed at its month-end
 * (capped at `today`) and a date in between is interpolated linearly from the
 * closes either side. Undefined before the series' first month.
 */
export function closeOn(series: PriceSeries, date: string, today: string = getTodayISO()): number | undefined {
  const byDate = new Map<string, number>();
  for (const [pointDate, value] of series.points) {
    const at = pointDate.endsWith('-01') ? monthEndOf(pointDate) : pointDate;
    byDate.set(at > today ? today : at, value);
  }
  const closes = [...byDate.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  if (closes.length === 0 || date < series.points[0][0]) return undefined;
  if (date <= closes[0][0]) return closes[0][1];
  for (let i = 1; i < closes.length; i++) {
    const [d1, v1] = closes[i];
    if (date > d1) continue;
    const [d0, v0] = closes[i - 1];
    const span = (Date.parse(d1) - Date.parse(d0)) / 86_400_000;
    const into = (Date.parse(date) - Date.parse(d0)) / 86_400_000;
    return span > 0 ? v0 + (v1 - v0) * (into / span) : v1;
  }
  return closes[closes.length - 1][1];
}

