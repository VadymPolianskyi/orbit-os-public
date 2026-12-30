// Yahoo Finance's own (unofficial, undocumented, but the same endpoint
// libraries like yfinance use) chart API has real quotes for both US and B3
// tickers — including Brazilian FIIs, which no "official" free stock API
// covers. Browsers can't call it directly (Yahoo sends no CORS headers).
//
// Every call goes through this app's own server: `/yahoo/...`, forwarded by the Vite dev server
// (`vite.config.ts`) and by Caddy in production (`deploy/Caddyfile`). There used to be public
// CORS proxies as a fallback. They are gone on purpose: a 404 for one unknown ticker was enough
// to send the household's holdings to a stranger's server, whose answer then became the price.
//
// Quotes are BATCHED (see `yahooSparkQuotes`): 20 symbols cost one request.
//
// **Yahoo rate-limits by IP, and this app is what trips it.** The old
// one-request-per-symbol loop (plus a retry pass, plus useAssetPriceHistory)
// fired 40-120 requests per refresh cycle and got this machine's own IP
// answered with `Edge: Too Many Requests` for everything, proxy or not.
// Batching is the actual fix; if you ever go back to per-symbol fetching at
// volume, expect the block to come back.
const YAHOO_PREFIX = '/yahoo';

/** One Yahoo API call. `path` is everything after the origin, e.g. `/v8/finance/chart/AAPL`. */
async function yahooFetch(path: string, timeoutMs = 10_000): Promise<unknown | null> {
  try {
    const res = await fetch(`${YAHOO_PREFIX}${path}`, { signal: AbortSignal.timeout(timeoutMs) });
    // A non-2xx is Yahoo's own answer: 404 for an unknown ticker, 429 when rate-limited.
    return res.ok ? await res.json() : null;
  } catch {
    return null; // network error, timeout, or not JSON
  }
}

/**
 * Which price namespace a symbol belongs to. Passing this in is not optional
 * politeness — ticker namespaces collide badly, and guessing is how a holding
 * ends up priced as something else entirely:
 *
 *   "Gold"  → GOLD is Barrick Gold Corp (~$27/share), not gold bullion
 *   "BTC"   → an equity ticker (~$30), not Bitcoin (~$100k)
 *   "ETH"   → likewise (~$20), not Ethereum
 *   "USD"   → ProShares Ultra Semiconductors (~$88), not one dollar
 *
 * Each of those silently produced confident, wildly wrong valuations.
 */
export type PriceKind = 'equity' | 'crypto';

/**
 * Yahoo tickers to try for a held symbol, in order, since nothing here records
 * which exchange an asset trades on.
 *
 * Crypto lives in its own `SYMBOL-USD` namespace, which is unambiguous — that
 * is where BTC-USD and ETH-USD give real coin prices.
 *
 * For equities: B3 codes end in a digit (VALE3, ITUB4, CPTS11) and take `.SA`.
 * Everything else is tried bare first, then with the two suffixes that matter
 * in this portfolio — Yahoo writes US share classes with a dash (HEI.A →
 * HEI-A), and London-listed UCITS ETFs need `.L` (VWRA, AGGU return "Not
 * Found" bare).
 */
export function yahooSymbolCandidates(symbol: string, kind: PriceKind = 'equity'): string[] {
  if (kind === 'crypto') return [`${symbol}-USD`];
  if (/\d$/.test(symbol)) return [`${symbol}.SA`];
  const candidates = [symbol];
  const dashed = symbol.replace(/\./g, '-');
  if (dashed !== symbol) candidates.push(dashed);
  candidates.push(`${symbol}.L`);
  return candidates;
}

export interface YahooChartResult {
  meta?: {
    regularMarketPrice?: number;
    currency?: string;
    fiftyTwoWeekHigh?: number;
    fiftyTwoWeekLow?: number;
    regularMarketVolume?: number;
    longName?: string;
    firstTradeDate?: number;
  };
  timestamp?: number[];
  indicators?: { quote?: { close?: (number | null)[]; volume?: (number | null)[] }[] };
}

/**
 * One `chart` call for `symbol`, tried against each proxy in turn. Returns the
 * first result block, or null when every proxy fails or the ticker doesn't
 * exist (plenty here don't — Tesouro Direto bonds and Brazilian hedge funds
 * have no Yahoo listing at all, and callers are expected to fall back).
 */
export async function yahooChart(symbol: string, query = '', kind: PriceKind = 'equity'): Promise<YahooChartResult | null> {
  for (const candidate of yahooSymbolCandidates(symbol, kind)) {
    const data = await yahooFetch(`/v8/finance/chart/${encodeURIComponent(candidate)}${query}`) as
      | { chart?: { result?: YahooChartResult[] } }
      | null;
    const result = data?.chart?.result?.[0];
    if (result) return result;
  }
  return null;
}

export interface YahooHistoryPoint {
  date: string; // YYYY-MM-DD
  close: number;
}

/**
 * Daily historical closes for `symbol` over `range` (e.g. `'1y'`, `'6mo'`,
 * `'max'` — same vocabulary Yahoo's own chart endpoint accepts). Same
 * proxy-chain/candidate-symbol machinery as `yahooChart`, just asking for
 * `interval=1d` history instead of a point-in-time quote. Null closes (Yahoo
 * emits these for holidays/gaps inside the requested range) are dropped
 * rather than surfaced as zero/undefined points.
 */
export async function yahooHistory(symbol: string, range: string, kind: PriceKind = 'equity'): Promise<YahooHistoryPoint[] | null> {
  const result = await yahooChart(symbol, `?range=${range}&interval=1d`, kind);
  const timestamps = result?.timestamp;
  const closes = result?.indicators?.quote?.[0]?.close;
  if (!timestamps || !closes) return null;
  const points: YahooHistoryPoint[] = [];
  for (let i = 0; i < timestamps.length; i++) {
    const close = closes[i];
    if (close == null) continue;
    const date = new Date(timestamps[i] * 1000).toISOString().slice(0, 10);
    points.push({ date, close });
  }
  return points;
}

export interface SparkQuote {
  /** Latest price, in `currency`. */
  price: number;
  currency: string;
}

// One `spark` URL carries this many tickers. Yahoo accepts more, but a very
// long query string is the kind of thing a proxy truncates, and a smaller
// chunk means a single failure loses less. At 40, a 60-symbol portfolio is
// two requests instead of the 120 the per-symbol loop used to make.
const SPARK_BATCH_SIZE = 40;

/**
 * The currency a Yahoo ticker quotes in, from its suffix alone — `null` when
 * the suffix doesn't settle it.
 *
 * Getting this wrong is not a rounding error, it's a 5x valuation error (a
 * BRL price read as USD), so this only answers where the answer is certain.
 * `.L` is the deliberate `null`: the LSE quotes UCITS ETFs in USD but plenty
 * of other lines in pence, and nothing in the ticker says which. Those fall
 * through to `yahooChart`, whose `meta.currency` is authoritative.
 */
function currencyFromCandidate(candidate: string): string | null {
  if (candidate.endsWith('-USD')) return 'USD';
  if (candidate.endsWith('.SA')) return 'BRL';
  if (!candidate.includes('.')) return 'USD';
  return null;
}

/**
 * Quotes for many symbols at once, via Yahoo's `spark` endpoint — the whole
 * point of this function is that N symbols cost ⌈N/40⌉ requests instead of N
 * (or 2N once the old code's retry pass ran). That request count is what
 * decides whether Yahoo rate-limits the caller's IP, so batching is the
 * difference between prices that load in under a second and prices that
 * don't load at all.
 *
 * Symbols are looked up under every spelling `yahooSymbolCandidates` would
 * try, all in the same batch: `spark` simply omits tickers it doesn't
 * recognise, so an unknown spelling costs nothing and the first candidate
 * that comes back wins. `symbols` order is preserved into the batches, so
 * callers that put the holdings they actually own first get them in the
 * first request.
 *
 * Returns only what resolved. A symbol missing from the result either has no
 * Yahoo listing (Tesouro Direto, Brazilian hedge funds) or quotes in a
 * currency the suffix can't prove — callers fall back to `yahooChart` per
 * symbol for those.
 */
export interface SparkBatchResult {
  quotes: Record<string, SparkQuote>;
  /**
   * Whether any batch request actually got an answer. This separates "Yahoo
   * says it has never heard of Tesouro SELIC" from "every transport is
   * rate-limited right now", which look identical in `quotes` (both empty)
   * and must not be treated the same: the first is worth remembering, the
   * second is worth retrying.
   */
  answered: boolean;
}

export async function yahooSparkQuotes(symbols: string[], kind: PriceKind = 'equity'): Promise<SparkBatchResult> {
  // Candidate → the original symbol that asked for it, in priority order.
  // Two symbols can never share a candidate (the spellings are derived from
  // the symbol itself), so a plain Map is enough.
  const owner = new Map<string, string>();
  for (const symbol of symbols) {
    for (const candidate of yahooSymbolCandidates(symbol, kind)) {
      if (currencyFromCandidate(candidate) === null) continue;
      if (!owner.has(candidate)) owner.set(candidate, symbol);
    }
  }

  const candidates = [...owner.keys()];
  const quotes: Record<string, SparkQuote> = {};
  let answered = false;

  for (let i = 0; i < candidates.length; i += SPARK_BATCH_SIZE) {
    const chunk = candidates.slice(i, i + SPARK_BATCH_SIZE);
    const data = (await yahooFetch(
      `/v8/finance/spark?symbols=${chunk.map(encodeURIComponent).join(',')}&range=1d&interval=1d`
    )) as Record<string, { close?: (number | null)[]; fulldayPrice?: number; chartPreviousClose?: number }> | null;
    if (!data) continue;
    answered = true;

    for (const candidate of chunk) {
      const symbol = owner.get(candidate);
      if (!symbol || quotes[symbol]) continue; // an earlier candidate already won
      const entry = data[candidate];
      if (!entry) continue;
      // `fulldayPrice` is the live intraday mark; `close` is the last bar in
      // the 1d window; `chartPreviousClose` covers a symbol whose session
      // hasn't opened yet (a B3 ticker at 06:00 local). Each is a real price,
      // in that order of freshness.
      const price =
        entry.fulldayPrice ??
        [...(entry.close ?? [])].reverse().find((c): c is number => typeof c === 'number') ??
        entry.chartPreviousClose;
      const currency = currencyFromCandidate(candidate);
      if (typeof price !== 'number' || !Number.isFinite(price) || price <= 0 || !currency) continue;
      quotes[symbol] = { price, currency };
    }
  }

  return { quotes, answered };
}
