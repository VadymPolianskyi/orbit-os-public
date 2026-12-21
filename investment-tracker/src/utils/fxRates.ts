import { getTodayISO } from './dateUtils';

// Real fiat currencies this app converts to USD via a live lookup. USD needs
// no conversion; USDT is a stablecoin (no meaningful fiat FX history) and is
// always treated as ~1:1 with USD elsewhere in the app.
export const FX_LOOKUP_CURRENCIES = ['BRL', 'EUR', 'CHF', 'UAH'] as const;
export type FxLookupCurrency = (typeof FX_LOOKUP_CURRENCIES)[number];

export function isFxLookupCurrency(currency: string): currency is FxLookupCurrency {
  return (FX_LOOKUP_CURRENCIES as readonly string[]).includes(currency);
}

const CACHE_KEY = 'investment-fx-rate-cache';

const LATEST = 'latest';

// Reads the persisted (dated-only) cache. Older builds also persisted
// '<CUR>:latest' entries with no expiry, which froze "live" rates forever —
// those are dropped here (and the cleaned cache written back) on first read.
function readCache(): Record<string, number> {
  let cache: Record<string, number>;
  try {
    cache = JSON.parse(localStorage.getItem(CACHE_KEY) ?? '{}');
  } catch {
    return {};
  }
  const staleKeys = Object.keys(cache).filter((k) => k.endsWith(`:${LATEST}`));
  if (staleKeys.length > 0) {
    for (const k of staleKeys) delete cache[k];
    try { writeCache(cache); } catch { /* storage unavailable — ignore */ }
  }
  return cache;
}

function writeCache(cache: Record<string, number>): void {
  localStorage.setItem(CACHE_KEY, JSON.stringify(cache));
}

// '@latest' moves every day, so it's never persisted — only kept in memory
// for as long as useFxRates' own refresh cadence (10 min).
const LATEST_TTL_MS = 10 * 60_000;
const latestCache = new Map<string, { rate: number; fetchedAt: number }>();

/** Test-only: clear the in-memory '@latest' cache. */
export function __resetLatestFxCache(): void {
  latestCache.clear();
}

// A date beyond what the feed has published yet (today, or a future-dated
// entry) has no dated release — fall back to '@latest'.
function resolveDateSegment(date: string): string {
  return date >= getTodayISO() ? LATEST : date;
}

// Community-maintained daily FX/crypto rate feed, served over jsdelivr's CDN
// (which sends proper CORS headers — unlike most plain FX-rate APIs, this
// one actually works from a browser) with real historical-by-date releases,
// not just a "latest" snapshot. See https://github.com/fawazahmed0/exchange-api.
function feedUrl(dateSegment: string, from: string): string {
  return `https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@${dateSegment}/v1/currencies/${from.toLowerCase()}.json`;
}

/**
 * USD-per-unit rate for `currency` on `date` (ISO yyyy-mm-dd), e.g. 0.195 for
 * BRL on a day where 1 BRL = $0.195. Dated results are cached in
 * localStorage per (currency, date) so the same lookup never re-fetches, and
 * so historical rates keep working offline once fetched at least once.
 * Today/future dates resolve to '@latest', which is cached in memory only,
 * with a 10-minute TTL.
 */
export async function fetchFxRateToUSD(currency: string, date: string): Promise<number> {
  if (currency === 'USD' || currency === 'USDT') return 1;
  if (!isFxLookupCurrency(currency)) {
    throw new Error(`No FX lookup available for ${currency}`);
  }

  const dateSegment = resolveDateSegment(date);
  const cacheKey = `${currency}:${dateSegment}`;
  const isLatest = dateSegment === LATEST;
  const cache = readCache();
  if (isLatest) {
    const hit = latestCache.get(currency);
    if (hit && Date.now() - hit.fetchedAt < LATEST_TTL_MS) return hit.rate;
  } else if (cache[cacheKey] !== undefined) {
    return cache[cacheKey];
  }

  // A timeout, not just an error path: a request that never answers used to
  // hang the whole history rebuild indefinitely.
  const res = await fetch(feedUrl(dateSegment, currency), { signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`FX lookup failed (HTTP ${res.status})`);
  const data = await res.json();
  const rate = data?.[currency.toLowerCase()]?.usd;
  if (typeof rate !== 'number') throw new Error('FX lookup returned no rate');

  if (isLatest) {
    latestCache.set(currency, { rate, fetchedAt: Date.now() });
  } else {
    cache[cacheKey] = rate;
    writeCache(cache);
  }
  return rate;
}
