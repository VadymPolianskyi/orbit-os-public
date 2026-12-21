import { COINGECKO } from '../hooks/useCryptoPrices';

/** Daily closes keyed by `YYYY-MM-DD`. */
export type DailyCloses = Record<string, number>;

/**
 * CoinGecko's keyless tier serves at most 90 days and **refuses** anything
 * longer rather than returning less — verified: `days=90` answers 200 while
 * `days=365` and `days=730` fail outright. Asking for more is how a first
 * attempt at this reported every single coin as "no history available".
 */
export const COINGECKO_MAX_DAYS = 90;
/** Re-tested 2026-10: `days=365&interval=daily` answers 200 again. Tried first, 90 stays the fallback. */
export const COINGECKO_LONG_DAYS = 365;

/** Spacing between coin requests; the keyless tier rate-limits a burst. */
export const COINGECKO_SPACING_MS = 1_200;
const COINGECKO_BACKOFF_MS = 4_000;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isoDay(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

// Past closes never change, so a series fetched today is reused for the rest
// of the day. Without this every re-run paid the full CoinGecko pacing again
// (minutes) and re-earned the rate limits that made the first run patchy.
const CACHE_KEY = 'investment-price-history-daily';
// `closes: null` records a lookup that failed today, so a re-run skips it
// instead of paying three backoff rounds again for a coin CoinGecko won't
// serve (delisted or renamed ids fail every single time).
type HistoryCache = Record<string, { fetchedOn: string; closes: DailyCloses | null }>;

function readCache(): HistoryCache {
  try {
    return JSON.parse(localStorage.getItem(CACHE_KEY) ?? '{}') as HistoryCache;
  } catch {
    return {};
  }
}

/** `undefined` = not looked up today; `null` = looked up today and failed. */
function cached(key: string): DailyCloses | null | undefined {
  const hit = readCache()[key];
  return hit && hit.fetchedOn === isoDay(Date.now()) ? hit.closes : undefined;
}

function remember(key: string, closes: DailyCloses | null): void {
  try {
    const today = isoDay(Date.now());
    const all = readCache();
    // Drop anything not from today while we're here — it's stale by definition.
    const fresh: HistoryCache = Object.fromEntries(Object.entries(all).filter(([, v]) => v.fetchedOn === today));
    fresh[key] = { fetchedOn: today, closes };
    localStorage.setItem(CACHE_KEY, JSON.stringify(fresh));
  } catch {
    // Storage full or unavailable — only costs a refetch.
  }
}

/** Dev-server proxy first (server-side requests aren't throttled the way the browser's are), direct as fallback. */
async function coingeckoFetch(path: string): Promise<Response | null> {
  for (const base of ['/coingecko', 'https://api.coingecko.com']) {
    try {
      const res = await fetch(`${base}${path}`, { signal: AbortSignal.timeout(15_000) });
      if (res.ok) return res;
    } catch {
      // try the next route
    }
  }
  return null;
}

async function coingeckoAttempt(id: string, days: number): Promise<DailyCloses | null> {
  try {
    const res = await coingeckoFetch(`/api/v3/coins/${id}/market_chart?vs_currency=usd&days=${days}&interval=daily`);
    if (!res) return null;
    const data = (await res.json()) as { prices?: [number, number][] };
    if (!data.prices) return null;
    const out: DailyCloses = {};
    for (const [ms, price] of data.prices) {
      if (typeof price === 'number' && Number.isFinite(price)) out[isoDay(ms)] = price;
    }
    return Object.keys(out).length > 0 ? out : null;
  } catch {
    return null;
  }
}

/** Daily USD closes for one coin. Free, no key, CORS-enabled — no proxy needed. */
export async function coingeckoDailyHistory(symbol: string, days: number, attempts = 3): Promise<DailyCloses | null> {
  const id = COINGECKO[symbol];
  if (!id) return null;
  const key = `cg:${id}:${days > COINGECKO_MAX_DAYS ? 'long' : 'short'}`;
  const hit = cached(key);
  if (hit !== undefined) return hit;
  // Always the full window: it's the same one request either way, and the
  // cached series then serves any shorter question asked later today.
  for (let attempt = 0; attempt < attempts; attempt++) {
    const closes =
      (days > COINGECKO_MAX_DAYS && (await coingeckoAttempt(id, Math.min(days, COINGECKO_LONG_DAYS)))) ||
      (await coingeckoAttempt(id, COINGECKO_MAX_DAYS));
    if (closes) {
      remember(key, closes);
      return closes;
    }
    await sleep(COINGECKO_BACKOFF_MS * (attempt + 1));
  }
  // Deliberately NOT remembered as a failure: a 429 is transient, and caching
  // it for the day froze XCH at a flat price for a whole rebuild.
  return null;
}

/** True when a coin's history is already cached today, i.e. no request (and no pacing) needed. */
export function hasCachedCoinHistory(symbol: string): boolean {
  const id = COINGECKO[symbol];
  return !!id && cached(`cg:${id}:long`) !== undefined;
}

/**
 * Daily USD closes for a coin from Binance's public spot API (`<SYMBOL>USDT`).
 * Unlike CoinGecko's keyless tier (90 days max) this serves years of history,
 * has CORS headers and needs no key, so it is the primary source for a
 * six-month rebuild. Returns null for coins Binance doesn't list.
 */
export async function binanceDailyHistory(symbol: string, fromDate: string): Promise<DailyCloses | null> {
  const key = `bn:${symbol}:${fromDate}`;
  const hit = cached(key);
  if (hit !== undefined) return hit;
  try {
    const res = await fetch(
      `https://api.binance.com/api/v3/klines?symbol=${encodeURIComponent(symbol)}USDT&interval=1d` +
        `&startTime=${Date.parse(fromDate)}&limit=1000`,
      { signal: AbortSignal.timeout(15_000) }
    );
    if (res.ok) {
      const rows = (await res.json()) as [number, string, string, string, string][];
      const out: DailyCloses = {};
      for (const row of rows) {
        const close = Number(row[4]);
        if (Number.isFinite(close) && close > 0) out[isoDay(row[0])] = close;
      }
      if (Object.keys(out).length > 0) {
        remember(key, out);
        return out;
      }
      remember(key, null); // listed, but nothing in the window — a real answer
    } else if (res.status === 400) {
      remember(key, null); // "Invalid symbol": Binance doesn't list it, which won't change today
    }
  } catch {
    // network error or timeout — transient, so not remembered; caller tries the next source
  }
  return null;
}

// Binance tickers that are NOT the coin this app means by that symbol (found by
// comparing Binance to CoinGecko); never used even when no live price is at hand.
export const BINANCE_COLLISIONS = new Set(['BETA', 'DOGS', 'GAL', 'GRAM', 'LIT', 'MATIC', 'OM']);

/** Binance serves 1000 candles per call; this walks forward until today so a multi-year series comes back whole. */
export async function binanceDailyHistoryAll(symbol: string, fromDate: string): Promise<DailyCloses | null> {
  const all: DailyCloses = {};
  let from = fromDate;
  for (let page = 0; page < 5; page++) {
    const closes = await binanceDailyHistory(symbol, from);
    if (!closes) break;
    const dates = Object.keys(closes).sort();
    Object.assign(all, closes);
    const last = dates[dates.length - 1];
    if (dates.length < 900 || last >= isoDay(Date.now())) break;
    from = isoDay(Date.parse(last) + 86_400_000);
  }
  return Object.keys(all).length > 0 ? all : null;
}

/** Current USD price per symbol from CoinGecko in one request — used to sanity-check other feeds. */
export async function coingeckoSpot(symbols: string[]): Promise<Record<string, number>> {
  const ids = symbols.filter((s) => COINGECKO[s]).map((s) => COINGECKO[s]);
  if (ids.length === 0) return {};
  // The keyless tier rate-limits bursts; this is one cheap request but it must
  // not silently come back empty, or every price check built on it is skipped.
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const res = await coingeckoFetch(`/api/v3/simple/price?ids=${ids.join(',')}&vs_currencies=usd`);
      if (res) {
        const data = (await res.json()) as Record<string, { usd?: number }>;
        const out: Record<string, number> = {};
        for (const s of symbols) {
          const usd = COINGECKO[s] ? data[COINGECKO[s]]?.usd : undefined;
          if (typeof usd === 'number' && usd > 0) out[s] = usd;
        }
        return out;
      }
    } catch {
      // retry
    }
    await sleep(COINGECKO_BACKOFF_MS * (attempt + 1));
  }
  return {};
}

interface NasdaqHistoryResponse {
  data?: { tradesTable?: { rows?: { date?: string; close?: string }[] } } | null;
}

/**
 * Daily closes for a US ticker, via the dev proxy (same reasons as the live
 * quote: no CORS headers, wants a browser UA). Dates arrive as `MM/DD/YYYY`
 * and prices as `"$330.32"`; both are normalised here.
 */
export async function nasdaqDailyHistory(symbol: string, fromDate: string, toDate: string): Promise<DailyCloses | null> {
  const key = `nq:${symbol}:${fromDate}`;
  const hit = cached(key);
  if (hit !== undefined) return hit;
  // Only a JSON answer from Nasdaq itself is remembered as "not listed". A failed request, or an HTML page (a
  // deployment without the /nasdaq route serves index.html there), says nothing about the ticker — caching it
  // for the day is how every US stock once went missing from the performance chart.
  let definitiveMisses = 0;
  for (const assetclass of ['stocks', 'etf'] as const) {
    try {
      const res = await fetch(
        `/nasdaq/api/quote/${encodeURIComponent(symbol)}/historical?assetclass=${assetclass}` +
          `&fromdate=${fromDate}&todate=${toDate}&limit=9999`,
        { signal: AbortSignal.timeout(15_000) }
      );
      if (!res.ok) continue;
      const data = (await res.json()) as NasdaqHistoryResponse;
      const rows = data?.data?.tradesTable?.rows;
      if (!rows || rows.length === 0) {
        definitiveMisses++;
        continue; // wrong asset class — try the other
      }
      const out: DailyCloses = {};
      for (const row of rows) {
        if (!row.date || !row.close) continue;
        const [m, d, y] = row.date.split('/');
        const close = Number(row.close.replace(/[$,]/g, ''));
        if (!y || !Number.isFinite(close) || close <= 0) continue;
        out[`${y}-${m}-${d}`] = close;
      }
      if (Object.keys(out).length > 0) {
        remember(key, out);
        return out;
      }
    } catch {
      // try the next asset class, then give up
    }
  }
  if (definitiveMisses === 2) remember(key, null);
  return null;
}

/**
 * The close on `date`, or the most recent one before it — markets shut at
 * weekends and the portfolio is still worth something on a Sunday, which is
 * what every brokerage statement does too.
 */
export function closeOnOrBefore(closes: DailyCloses, date: string): number | null {
  if (closes[date] !== undefined) return closes[date];
  let best: string | null = null;
  for (const day of Object.keys(closes)) {
    if (day <= date && (best === null || day > best)) best = day;
  }
  return best === null ? null : closes[best];
}

/**
 * Daily USD closes for a coin from Gate.io's public spot API (`<SYMBOL>_USDT`).
 * Keyless, CORS-enabled, and it lists far more small caps than Binance does
 * (XCH, DRIFT, GOAT, MOCA, WOD, BLD, LIME, ALIGN…), with history kept after a
 * coin stops trading elsewhere. Like Binance it is keyed by ticker, so callers
 * must check the series is the coin they mean (`agreesWithTrades`).
 * Gate allows at most 1000 candles per call, so the window is walked in pages.
 */
export async function gateDailyHistoryAll(symbol: string, fromDate: string): Promise<DailyCloses | null> {
  const key = `gt:${symbol}:${fromDate}`;
  const hit = cached(key);
  if (hit !== undefined) return hit;
  const out: DailyCloses = {};
  const now = Math.floor(Date.now() / 1000);
  let from = Math.floor(Date.parse(fromDate) / 1000);
  try {
    while (from < now) {
      const to = Math.min(from + 999 * 86_400, now);
      const res = await fetch(
        `https://api.gateio.ws/api/v4/spot/candlesticks?currency_pair=${encodeURIComponent(symbol)}_USDT&interval=1d&from=${from}&to=${to}`,
        { signal: AbortSignal.timeout(15_000) }
      );
      if (res.status === 400) {
        remember(key, null); // INVALID_CURRENCY_PAIR — not listed
        return null;
      }
      if (!res.ok) return null; // transient; not remembered
      // [time (s), quote volume, close, high, low, open, base volume, closed]
      const rows = (await res.json()) as [string, string, string][];
      for (const row of rows) {
        const close = Number(row[2]);
        if (Number.isFinite(close) && close > 0) out[isoDay(Number(row[0]) * 1000)] = close;
      }
      from = to + 86_400;
    }
  } catch {
    return Object.keys(out).length > 0 ? out : null; // transient; keep what arrived, don't remember
  }
  const result = Object.keys(out).length > 0 ? out : null;
  remember(key, result);
  return result;
}

/** A price the user actually traded at, in the same currency as the series it is compared with. */
export interface TradePrice {
  date: string;
  price: number;
}

/**
 * Whether a ticker-keyed series is the asset the user holds, judged by the
 * prices they actually traded at: the median of close ÷ trade price over the
 * trades the series covers must sit within ⅓–3. Ticker collisions are off by an
 * order of magnitude or more (Gate's GRAM is $0.72, the user's was $0.005). The
 * band is wide because a booked rate is not always a market price: imported
 * transfers carry the average cost (ADA sold "at $1.15" on a day it traded at
 * $0.55), and a 0.6–1.6 band threw out ADA's real Binance history for that.
 * `undefined` = no trade to compare with.
 */
export function agreesWithTrades(closes: DailyCloses, trades: TradePrice[]): boolean | undefined {
  const days = Object.keys(closes).sort();
  if (days.length === 0) return false;
  const first = days[0];
  const last = days[days.length - 1];
  const ratios: number[] = [];
  for (const t of trades) {
    if (!(t.price > 0) || t.date < first || t.date > last) continue;
    const close = closeOnOrBefore(closes, t.date);
    if (close !== null) ratios.push(close / t.price);
  }
  if (ratios.length === 0) return undefined;
  ratios.sort((a, b) => a - b);
  const median = ratios[Math.floor(ratios.length / 2)];
  return median >= 1 / 3 && median <= 3;
}

/**
 * A daily series drawn straight between the prices the user traded at — the
 * fallback for what no market feed lists (Tesouro Direto bonds, private funds,
 * delisted tickers). A bond accrues between a purchase and a sale; drawing a
 * line between them spreads that over the days in between, where a flat
 * last-trade price would put the whole gain on the day it was sold.
 * Same-day trades are averaged. Nothing is extended past the last point.
 */
export function interpolateTradePrices(points: TradePrice[]): DailyCloses {
  const byDay = new Map<string, number[]>();
  for (const p of points) {
    if (!(p.price > 0)) continue;
    byDay.set(p.date, [...(byDay.get(p.date) ?? []), p.price]);
  }
  const days = [...byDay.keys()].sort();
  const avg = (d: string) => byDay.get(d)!.reduce((a, b) => a + b, 0) / byDay.get(d)!.length;
  const out: DailyCloses = {};
  for (let i = 0; i < days.length; i++) {
    const d0 = days[i];
    const p0 = avg(d0);
    out[d0] = p0;
    if (i + 1 === days.length) break;
    const d1 = days[i + 1];
    const p1 = avg(d1);
    const t0 = Date.parse(d0);
    const span = Date.parse(d1) - t0;
    for (let t = t0 + 86_400_000; t < t0 + span; t += 86_400_000) {
      out[isoDay(t)] = p0 + ((p1 - p0) * (t - t0)) / span;
    }
  }
  return out;
}

/** Joins several series day by day; on a day more than one has, the earlier argument wins. */
export function mergeCloses(...series: (DailyCloses | null | undefined)[]): DailyCloses | null {
  const out: DailyCloses = {};
  for (const s of [...series].reverse()) if (s) Object.assign(out, s);
  return Object.keys(out).length > 0 ? out : null;
}

/** True when `closes` has a price within `slackDays` of both ends of [from, to]. */
export function coversWindow(closes: DailyCloses | null, from: string, to: string, slackDays = 5): boolean {
  if (!closes) return false;
  const days = Object.keys(closes).sort();
  if (days.length === 0) return false;
  const slack = slackDays * 86_400_000;
  return Date.parse(days[0]) <= Date.parse(from) + slack && Date.parse(days[days.length - 1]) >= Date.parse(to) - slack;
}
