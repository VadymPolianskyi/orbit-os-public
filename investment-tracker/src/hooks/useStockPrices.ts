import { useState, useEffect, useCallback, useRef } from 'react';
import type { FxRateMap } from './useFxRates';
import { yahooChart } from '../utils/yahoo';
import { fetchStockQuotes } from '../utils/quoteFeeds';
import { readCachedPriceMap, writeCachedPrices, readUnlistedSymbols, markUnlistedSymbols } from '../utils/priceCache';
import { t } from '../i18n';

export type StockPriceMap = Record<string, number | null>;

export interface StockPricesResult {
  prices: StockPriceMap;
  // Symbols whose most recent fetch attempt failed to return a price. `prices`
  // still holds whatever value was last fetched successfully (see below) — a
  // symbol in here just means that value is no longer confirmed fresh.
  staleSymbols: Set<string>;
  loading: boolean;
  lastUpdated: Date | null;
  error: string | null;
  refresh: () => void;
}

const REFRESH_MS = 15 * 60_000;

// A background cycle is skipped when one with the SAME inputs already ran
// this recently — React's StrictMode double-mount fires the effect twice, and
// the second pass is pure waste. Keyed on the inputs, not just on time,
// because `fxRates.BRL` arrives a moment after mount and a cycle without it
// has to be redone: every BRL quote is dropped for want of a conversion rate,
// which is exactly how a throttle on time alone left the whole Brazilian half
// of the portfolio unpriced. The user's own "Refresh prices" button passes
// `force` and is never throttled.
const MIN_REFETCH_GAP_MS = 60_000;

// How many leftovers the slow per-symbol pass will look up in one cycle.
// Bounded so a portfolio full of unlisted holdings can't turn every refresh
// into a minutes-long crawl; combined with the unlisted cache, the real
// leftovers converge to ~none after the first cycle or two.
const MAX_FALLBACK_LOOKUPS = 10;

function toUSD(price: number, currency: string, fxBRL: number | undefined): number | null {
  if (currency === 'USD') return price;
  if (currency === 'BRL' && fxBRL) return price * fxBRL;
  return null;
}

/**
 * Live stock/FII prices for any Stock-class asset, US or B3, via Yahoo
 * Finance (see `src/utils/yahoo.ts`). Converts BRL-quoted tickers to USD
 * using `fxRates` (Transaction.rate is always USD per unit).
 *
 * Two passes, in this order:
 *
 *  1. **Per venue** — `fetchStockQuotes` asks B3 for Brazilian tickers and
 *     Nasdaq for US ones, a few at a time, falling back to Yahoo only for
 *     what neither lists. Yahoo alone used to serve everything and now
 *     answers `Too Many Requests` to this IP for days at a time, which is what
 *     left the holdings table showing "62 prices couldn't refresh".
 *  2. **Per symbol** — only for what pass 1 didn't resolve, via `yahooChart`,
 *     whose `meta.currency` is authoritative for tickers whose quote currency
 *     can't be read off the suffix (LSE lines, mainly). This is the slow
 *     path, so it deliberately runs on the leftovers, not on everything.
 *
 * `symbols` order is preserved throughout — callers pass the holdings they
 * actually own first, so those land in the first batch and, if pass 2 is
 * needed, get resolved before the long tail of closed positions.
 */
export function useStockPrices(symbols: string[], fxRates: FxRateMap): StockPricesResult {
  // Seeded from the persisted cache so the table renders real numbers on the
  // very first paint instead of a column of "—" that may never fill in.
  const [prices, setPrices] = useState<StockPriceMap>(() => readCachedPriceMap('stock'));
  // Everything restored from cache starts stale by definition: it's a real
  // price, but nothing has confirmed it this session yet. The UI's grey
  // "stale" tag says exactly that, and a successful fetch clears it.
  const [staleSymbols, setStaleSymbols] = useState<Set<string>>(() => new Set(Object.keys(readCachedPriceMap('stock'))));
  const [loading, setLoading] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Order matters (priority), so this is NOT sorted — it's deduped in place.
  // Callers keep it stable across renders; anything derived from live prices
  // would feed back into this key and re-fetch forever.
  const symbolsKey = [...new Set(symbols)].join(',');
  const fxBRL = fxRates.BRL;

  // A generation token, not a plain `cancelled` boolean, because `refresh()`
  // lets a second cycle start (user-triggered) while an earlier one from the
  // 15-minute interval is still mid-flight — the token lets the stale cycle
  // notice it's been superseded and stop applying its own results.
  const genRef = useRef(0);
  const lastFetchAtRef = useRef(0);
  const lastFetchKeyRef = useRef('');

  const fetchPrices = useCallback(async (force = false) => {
    if (!symbolsKey) return;
    const fetchKey = `${symbolsKey}|${fxBRL ?? ''}`;
    if (!force && fetchKey === lastFetchKeyRef.current && Date.now() - lastFetchAtRef.current < MIN_REFETCH_GAP_MS) return;
    lastFetchKeyRef.current = fetchKey;
    lastFetchAtRef.current = Date.now();
    const myGen = ++genRef.current;
    const uniqueSymbols = symbolsKey.split(',');
    setLoading(true);
    setError(null);

    const resolved: Record<string, number> = {};
    const { quotes, answered, fallbackAnswered } = await fetchStockQuotes(uniqueSymbols);
    if (genRef.current !== myGen) return;
    for (const [symbol, quote] of Object.entries(quotes)) {
      const usd = toUSD(quote.price, quote.currency, fxBRL);
      if (usd !== null) resolved[symbol] = usd;
    }

    // Pass 2 resolves the stragglers one at a time, and it is Yahoo-only:
    // `yahooChart`'s `meta.currency` is the authoritative answer for tickers
    // whose quote currency their own venue didn't give us (London UCITS
    // lines, mainly). So it's gated on YAHOO having answered, not on any feed
    // having answered — otherwise, with Yahoo rate-limited and B3/Nasdaq fine,
    // every leftover would be written off as unlisted for a week when the
    // truth is nobody asked. Known-unlisted symbols are skipped outright.
    if (fallbackAnswered) {
      const unlisted = readUnlistedSymbols('stock');
      const leftovers = uniqueSymbols.filter((s) => resolved[s] === undefined && !unlisted.has(s));
      const attempted = leftovers.slice(0, MAX_FALLBACK_LOOKUPS);
      const noListing: string[] = [];
      for (const symbol of attempted) {
        if (genRef.current !== myGen) return;
        const meta = (await yahooChart(symbol))?.meta;
        if (genRef.current !== myGen) return;
        const usd =
          typeof meta?.regularMarketPrice === 'number' && meta.currency
            ? toUSD(meta.regularMarketPrice, meta.currency, fxBRL)
            : null;
        if (usd !== null) resolved[symbol] = usd;
        else noListing.push(symbol);
      }
      markUnlistedSymbols('stock', noListing);
    }
    if (genRef.current !== myGen) return;

    // Don't overwrite a previously-fetched good price with null — a transient
    // lookup failure used to wipe the whole cell back to "—" even when a
    // perfectly good price was on screen a moment ago. Unresolved symbols are
    // marked stale instead; their last known value stays visible.
    const failed = uniqueSymbols.filter((s) => resolved[s] === undefined);
    if (Object.keys(resolved).length > 0) {
      setPrices((prev) => ({ ...prev, ...resolved }));
      writeCachedPrices('stock', resolved);
    }
    setStaleSymbols((prev) => {
      const next = new Set(prev);
      for (const s of Object.keys(resolved)) next.delete(s);
      for (const s of failed) next.add(s);
      return next;
    });

    setLastUpdated(new Date());
    if (!answered) setError(t('b-misc2.feed'));
    else if (failed.length > 0) setError(`${failed.length} stock price lookup(s) failed`);
    setLoading(false);
  }, [symbolsKey, fxBRL]);

  useEffect(() => {
    if (!symbolsKey) return;
    // `fetchPrices` is a memoised, externally-callable `refresh()` too (see
    // below), which the React Compiler treats more conservatively than a
    // plain function declared inline in the effect — calling it directly
    // here trips `react-hooks/set-state-in-effect` since the compiler can't
    // see past the `useCallback` boundary to confirm the setState calls
    // inside it are deferred past an `await`. Deferring the initial call to
    // a microtask (still fires before paint, well before REFRESH_MS) is
    // enough to satisfy it without losing the "fetch immediately on mount"
    // behavior.
    queueMicrotask(fetchPrices);
    const interval = setInterval(fetchPrices, REFRESH_MS);
    return () => clearInterval(interval);
  }, [symbolsKey, fetchPrices]);

  // The exposed refresh is the user-triggered one, so it bypasses the
  // background throttle above.
  const refresh = useCallback(() => { void fetchPrices(true); }, [fetchPrices]);

  return { prices, staleSymbols, loading, lastUpdated, error, refresh };
}
