import { useState, useEffect } from 'react';
import { fetchPriceSeries, type PriceHistoryMap } from '../utils/priceHistory';
import type { PriceKind } from '../utils/yahoo';

export interface PriceHistoryRequest {
  symbol: string;
  kind: PriceKind;
}

export interface PriceHistoryResult {
  history: PriceHistoryMap;
  loading: boolean;
}

/**
 * Monthly close history for each requested symbol, for valuing past holdings.
 * Keyed by symbol in the returned map; `kind` selects the price namespace (see
 * `yahooSymbolCandidates` — getting it wrong prices Bitcoin as a $30 stock).
 *
 * Results are cached in localStorage by `fetchPriceSeries`, so this is a
 * no-network no-op on repeat visits within the cache TTL.
 */
export function useAssetPriceHistory(requests: PriceHistoryRequest[]): PriceHistoryResult {
  const [history, setHistory] = useState<PriceHistoryMap>({});
  const [loading, setLoading] = useState(false);

  const requestKey = [...new Set(requests.map((r) => `${r.kind}:${r.symbol}`))].sort().join(',');

  useEffect(() => {
    if (!requestKey) return;
    const wanted = requestKey.split(',').map((entry) => {
      const [kind, ...rest] = entry.split(':');
      return { kind: kind as PriceKind, symbol: rest.join(':') };
    });
    let cancelled = false;

    (async () => {
      setLoading(true);
      // Sequential on purpose: this can be 60+ tickers, and firing them all at
      // once at a free, unauthenticated CORS proxy gets the batch rate-limited.
      // Everything is cached after the first pass, so the wait is one-time.
      for (const { symbol, kind } of wanted) {
        const series = await fetchPriceSeries(symbol, kind);
        if (cancelled) return;
        setHistory((prev) => ({ ...prev, [symbol]: series }));
      }
      if (!cancelled) setLoading(false);
    })();

    return () => {
      cancelled = true;
    };
  }, [requestKey]);

  return { history, loading };
}
