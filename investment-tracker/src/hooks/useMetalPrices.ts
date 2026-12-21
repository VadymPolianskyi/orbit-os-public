import { useState, useEffect, useCallback, useRef } from 'react';
import { readCachedPriceMap, writeCachedPrices } from '../utils/priceCache';
import { t } from '../i18n';

// Free, keyless, CORS-friendly spot-price endpoints — verified reachable
// directly from the browser. Only symbols listed here get a live lookup;
// everything else in the Metals class still falls back to manual currentPrice.
const METAL_ENDPOINTS: Record<string, string> = {
  Gold: 'https://api.gold-api.com/price/XAU',
};

// Exposed so callers (e.g. AssetClassPage's live/stale price tag) can tell
// which symbols this hook actually tracks, without duplicating the list.
export const METAL_SYMBOLS_WITH_LIVE_PRICE = new Set(Object.keys(METAL_ENDPOINTS));

export type MetalPriceMap = Record<string, number | null>;

export interface MetalPricesResult {
  prices: MetalPriceMap;
  // Symbols whose most recent fetch attempt failed. `prices` still holds the
  // last successfully-fetched value for these — see below.
  staleSymbols: Set<string>;
  loading: boolean;
  error: string | null;
  refresh: () => void;
}

const REFRESH_MS = 5 * 60_000;

export function useMetalPrices(symbols: string[]): MetalPricesResult {
  // Seeded from the persisted cache — see the same note in useStockPrices.
  const [prices, setPrices] = useState<MetalPriceMap>(() => readCachedPriceMap('metal'));
  const [staleSymbols, setStaleSymbols] = useState<Set<string>>(() => new Set(Object.keys(readCachedPriceMap('metal'))));
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const symbolsKey = [...new Set(symbols)].filter((s) => METAL_ENDPOINTS[s]).sort().join(',');

  // See useStockPrices for why this is a generation token rather than a
  // plain `cancelled` boolean: `refresh()` can start a second cycle while
  // the interval-driven one is still in flight.
  const genRef = useRef(0);

  const fetchPrices = useCallback(async () => {
    if (!symbolsKey) return;
    const myGen = ++genRef.current;
    const uniqueSymbols = symbolsKey.split(',');
    setLoading(true);
    setError(null);
    const results = await Promise.all(
      uniqueSymbols.map(async (sym) => {
        try {
          const res = await fetch(METAL_ENDPOINTS[sym], { signal: AbortSignal.timeout(8_000) });
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const data = await res.json();
          return [sym, typeof data.price === 'number' ? data.price : null] as const;
        } catch (e) {
          console.warn('[MetalPrices] fetch failed for', sym, e);
          return [sym, null] as const;
        }
      })
    );
    if (genRef.current !== myGen) return;
    // Don't overwrite a previously-fetched good price with null — a
    // transient lookup failure used to wipe the cell back to "—" even when a
    // perfectly good price was already on screen. Mark it stale instead.
    const fetched: Record<string, number> = {};
    for (const [sym, price] of results) {
      if (price !== null) fetched[sym] = price;
    }
    setPrices((prev) => ({ ...prev, ...fetched }));
    writeCachedPrices('metal', fetched);
    setStaleSymbols((prev) => {
      const next = new Set(prev);
      for (const [sym, price] of results) {
        if (price === null) next.add(sym);
        else next.delete(sym);
      }
      return next;
    });
    if (results.some(([, price]) => price === null)) setError(t('b-misc2.metal'));
    setLoading(false);
  }, [symbolsKey]);

  useEffect(() => {
    if (!symbolsKey) return;
    // See useStockPrices for why this is deferred to a microtask instead of
    // called directly — `fetchPrices` doubles as the externally-callable
    // `refresh()`, which trips `react-hooks/set-state-in-effect` when called
    // straight from the effect body.
    queueMicrotask(fetchPrices);
    const interval = setInterval(fetchPrices, REFRESH_MS);
    return () => clearInterval(interval);
  }, [symbolsKey, fetchPrices]);

  return { prices, staleSymbols, loading, error, refresh: fetchPrices };
}
