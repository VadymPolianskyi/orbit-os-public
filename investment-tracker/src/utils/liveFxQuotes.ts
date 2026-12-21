// Live USD→BRL / USD→UAH quotes for the Dashboard's exchange-rate strip (copied from hub — the suite shares no code).
//
// Primary feed: AwesomeAPI (economia.awesomeapi.com.br) — intraday quotes, no key,
// sends CORS headers, and carries the day's % change. Fallback: the fawazahmed0
// currency-api on jsDelivr (same feed investment-tracker uses) — daily rates only,
// so a quote from it has no change figure and is flagged `live: false`.

export type FxPair = 'USDBRL' | 'USDUAH';

export const FX_PAIRS: FxPair[] = ['USDBRL', 'USDUAH'];

export interface FxQuote {
  pair: FxPair;
  rate: number;
  /** Day's change in percent; null when the source doesn't report one. */
  pctChange: number | null;
  /** When the source quoted it (epoch ms). */
  quotedAt: number;
  /**
   * true = an intraday quote no older than LIVE_MAX_AGE_MS. false = a daily
   * reference rate from the fallback feed, or an intraday quote that has gone
   * old (weekend, or a stale cache answer).
   */
  live: boolean;
}

/**
 * One URL per pair, never the combined `USD-BRL,USD-UAH` form. AwesomeAPI's
 * CDN may serve a cached answer for up to 3 days (`stale-while-revalidate=259200`),
 * and the rarely requested combined URL was being served that way: on
 * 2026-11-03 it returned Monday's 17:04 close (5.4366) all morning while
 * `USD-BRL` alone had 5.4922.
 */
export const awesomeUrl = (pair: FxPair, cacheBust?: number) =>
  `https://economia.awesomeapi.com.br/json/last/${pair.slice(0, 3)}-${pair.slice(3)}${cacheBust ? `?t=${cacheBust}` : ''}`;

/** An intraday quote older than this is shown as "last known", not live. */
export const LIVE_MAX_AGE_MS = 30 * 60_000;
/** Below this age a quote is trusted as is; above it, one retry goes past the CDN cache. */
const RETRY_IF_OLDER_MS = 15 * 60_000;
export const FALLBACK_URL = 'https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/usd.json';

function positive(value: unknown): number | null {
  const n = typeof value === 'string' ? Number(value) : typeof value === 'number' ? value : NaN;
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** AwesomeAPI → quotes. Uses `bid`: the USD/UAH `ask` carries a wide retail spread. */
export function parseAwesome(json: unknown, now = Date.now()): Partial<Record<FxPair, FxQuote>> {
  const out: Partial<Record<FxPair, FxQuote>> = {};
  if (!json || typeof json !== 'object') return out;
  for (const pair of FX_PAIRS) {
    const row = (json as Record<string, unknown>)[pair] as Record<string, unknown> | undefined;
    if (!row) continue;
    const rate = positive(row.bid);
    if (rate == null) continue;
    const pct = Number(row.pctChange);
    const ts = Number(row.timestamp);
    const quotedAt = Number.isFinite(ts) && ts > 0 ? ts * 1000 : now;
    out[pair] = {
      pair,
      rate,
      pctChange: Number.isFinite(pct) ? pct : null,
      quotedAt,
      live: now - quotedAt <= LIVE_MAX_AGE_MS,
    };
  }
  return out;
}

/**
 * fawazahmed0 currency-api → quotes (daily reference rates), dated by the
 * feed's own `date` (noon UTC) so a newer intraday quote always outranks it.
 */
export function parseFallback(json: unknown, now: number): Partial<Record<FxPair, FxQuote>> {
  const out: Partial<Record<FxPair, FxQuote>> = {};
  const feed = json as { usd?: Record<string, unknown>; date?: unknown } | null;
  const usd = feed?.usd;
  if (!usd) return out;
  const dated = typeof feed?.date === 'string' ? Date.parse(`${feed.date}T12:00:00Z`) : NaN;
  const quotedAt = Number.isFinite(dated) ? Math.min(dated, now) : now;
  for (const pair of FX_PAIRS) {
    const rate = positive(usd[pair.slice(3).toLowerCase()]);
    if (rate != null) out[pair] = { pair, rate, pctChange: null, quotedAt, live: false };
  }
  return out;
}

async function getJson(url: string): Promise<unknown> {
  const res = await fetch(url, { signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

/** The newer of two quotes for the same pair (either may be missing). */
export function newerQuote(a: FxQuote | undefined, b: FxQuote | undefined): FxQuote | undefined {
  if (!a) return b;
  if (!b) return a;
  return b.quotedAt >= a.quotedAt ? b : a;
}

async function fetchAwesomePair(pair: FxPair): Promise<FxQuote | undefined> {
  let quote: FxQuote | undefined;
  try {
    quote = parseAwesome(await getJson(awesomeUrl(pair)))[pair];
  } catch {
    // retried below
  }
  if (quote && Date.now() - quote.quotedAt <= RETRY_IF_OLDER_MS) return quote;
  // Missing or old: ask once more past the CDN cache. Bucketed per minute so
  // repeated polls within a minute still share one cache entry.
  try {
    return newerQuote(quote, parseAwesome(await getJson(awesomeUrl(pair, Math.floor(Date.now() / 60_000))))[pair]);
  } catch {
    return quote;
  }
}

/** Fetches both pairs, filling whatever the live feed misses from the daily fallback. */
export async function fetchFxQuotes(): Promise<Partial<Record<FxPair, FxQuote>>> {
  const quotes: Partial<Record<FxPair, FxQuote>> = {};
  const fetched = await Promise.all(FX_PAIRS.map(fetchAwesomePair));
  FX_PAIRS.forEach((pair, i) => {
    if (fetched[i]) quotes[pair] = fetched[i];
  });
  if (FX_PAIRS.every((p) => quotes[p])) return quotes;
  try {
    const fallback = parseFallback(await getJson(FALLBACK_URL), Date.now());
    return { ...fallback, ...quotes };
  } catch {
    return quotes;
  }
}
