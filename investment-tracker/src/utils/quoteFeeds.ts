import { yahooSparkQuotes } from './yahoo';

export interface Quote {
  price: number;
  /** The currency `price` is quoted in — never guessed, always known per feed. */
  currency: string;
}

export interface QuoteBatch {
  quotes: Record<string, Quote>;
  /**
   * Whether any feed actually answered. Separates "this ticker isn't listed"
   * from "we couldn't reach anything", which look identical in `quotes` and
   * must not be treated alike — see useStockPrices.
   */
  answered: boolean;
  /**
   * Whether the Yahoo fallback specifically answered. A symbol only reaches
   * that fallback because its own venue doesn't list it, so Yahoo is the last
   * word on whether it exists anywhere — and Yahoo is the feed that spends
   * days rate-limited. Without this, a Yahoo outage reads as "AGGU and VWRA
   * are not real tickers" while B3 and Nasdaq answer happily for everything
   * else, and those symbols get written off for a week.
   */
  fallbackAnswered: boolean;
}

/**
 * Live quotes, from the exchange that actually lists the ticker.
 *
 * Yahoo Finance used to be the only source here, and it stopped working:
 * Yahoo rate-limits by IP and answers `Edge: Too Many Requests` to everything
 * — the chart endpoint, the spark endpoint, even `v1/test/getcrumb` — from a
 * blocked address, through any proxy, for days. Batching cut the request count
 * by ~50x but couldn't lift a block that was already in place, which is why
 * the holdings table still showed "62 prices couldn't refresh".
 *
 * So quotes now come from the venues themselves, each of which answers for
 * free, without a key, and without rate-limiting a normal portfolio refresh:
 *
 *  - **B3** (`cotacao.b3.com.br`) for Brazilian tickers — stocks and FIIs
 *    alike, quoted in BRL. It sends CORS headers, so it is called directly and
 *    keeps working with no dev server at all.
 *  - **Nasdaq** (`api.nasdaq.com`) for US tickers and ETFs, quoted in USD. No
 *    CORS, so it goes through the dev-server proxy (see vite.config.ts).
 *  - **Yahoo** for whatever neither covers — chiefly London-listed UCITS ETFs.
 *    It stays as the last resort precisely because it's the unreliable one.
 *
 * Neither B3 nor Nasdaq has a batch endpoint, so these are per-symbol calls
 * made a few at a time. That is affordable here in a way it never was with
 * Yahoo: measured end to end, seven B3 tickers take ~1.6s sequentially, and
 * neither venue objects to a handful of concurrent requests the way Yahoo's
 * edge does.
 */

// Small enough to look like a person loading a portfolio page, large enough
// that 40 holdings resolve in a couple of seconds rather than ten.
const CONCURRENCY = 5;

// B3 codes end in a digit (VALE3, ITUB4, CPTS11) — the same rule
// `yahooSymbolCandidates` uses to decide a ticker needs `.SA`.
export function isB3Symbol(symbol: string): boolean {
  return /\d$/.test(symbol);
}

async function mapWithConcurrency<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

/** `null` = this feed has no quote for the symbol; `answered` = the feed responded at all. */
interface FeedResult {
  quote: Quote | null;
  answered: boolean;
}

interface B3Response {
  BizSts?: { cd?: string };
  Trad?: { scty?: { SctyQtn?: { curPrc?: number } } }[];
}

async function fetchB3Quote(symbol: string): Promise<FeedResult> {
  try {
    const res = await fetch(`https://cotacao.b3.com.br/mds/api/v1/instrumentQuotation/${encodeURIComponent(symbol)}`, {
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return { quote: null, answered: false };
    const data = (await res.json()) as B3Response;
    const price = data?.Trad?.[0]?.scty?.SctyQtn?.curPrc;
    // A 200 with no trade block is B3 saying it doesn't list this code — an
    // answer, just not a price.
    if (typeof price !== 'number' || !Number.isFinite(price) || price <= 0) return { quote: null, answered: true };
    return { quote: { price, currency: 'BRL' }, answered: true };
  } catch {
    return { quote: null, answered: false };
  }
}

interface NasdaqResponse {
  data?: { primaryData?: { lastSalePrice?: string } } | null;
}

async function fetchNasdaqForAssetClass(symbol: string, assetclass: string): Promise<FeedResult> {
  try {
    const res = await fetch(`/nasdaq/api/quote/${encodeURIComponent(symbol)}/info?assetclass=${assetclass}`, {
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return { quote: null, answered: false };
    const data = (await res.json()) as NasdaqResponse;
    // "$336.9704" — and occasionally "N/A" outside trading hours for a thin
    // line, which parses to NaN and is rejected below.
    const raw = data?.data?.primaryData?.lastSalePrice;
    const price = raw ? Number(raw.replace(/[$,]/g, '')) : Number.NaN;
    if (!Number.isFinite(price) || price <= 0) return { quote: null, answered: true };
    return { quote: { price, currency: 'USD' }, answered: true };
  } catch {
    return { quote: null, answered: false };
  }
}

/**
 * Nasdaq keys quotes by asset class and returns an empty body for the wrong
 * one, so a share is tried first and an ETF second. Most holdings resolve on
 * the first call; only ETFs pay for the second.
 */
async function fetchNasdaqQuote(symbol: string): Promise<FeedResult> {
  const asStock = await fetchNasdaqForAssetClass(symbol, 'stocks');
  if (asStock.quote) return asStock;
  const asEtf = await fetchNasdaqForAssetClass(symbol, 'etf');
  return { quote: asEtf.quote, answered: asStock.answered || asEtf.answered };
}

export async function fetchStockQuotes(symbols: string[]): Promise<QuoteBatch> {
  const quotes: Record<string, Quote> = {};
  let answered = false;
  let fallbackAnswered = false;

  const b3Symbols = symbols.filter(isB3Symbol);
  const usSymbols = symbols.filter((s) => !isB3Symbol(s));

  const record = (symbol: string, result: FeedResult) => {
    if (result.answered) answered = true;
    if (result.quote) quotes[symbol] = result.quote;
  };

  await mapWithConcurrency(b3Symbols, CONCURRENCY, async (s) => record(s, await fetchB3Quote(s)));
  await mapWithConcurrency(usSymbols, CONCURRENCY, async (s) => record(s, await fetchNasdaqQuote(s)));

  // Last resort for anything the two venues don't list — London UCITS ETFs,
  // mainly. One batched request, so it costs little even when Yahoo is
  // blocked and it fails.
  const leftovers = symbols.filter((s) => !quotes[s]);
  if (leftovers.length > 0) {
    const yahoo = await yahooSparkQuotes(leftovers);
    if (yahoo.answered) {
      answered = true;
      fallbackAnswered = true;
    }
    Object.assign(quotes, yahoo.quotes);
  }

  return { quotes, answered, fallbackAnswered };
}
