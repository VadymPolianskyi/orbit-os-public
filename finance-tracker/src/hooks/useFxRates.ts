import { useCallback, useEffect, useState } from 'react';
import { fetchRatesToBRL, isStale, readCachedRates, type RatesToBRL } from '../utils/fxRates';

interface FxRatesResult {
  /** Reais per 1 unit of each currency. Starts from the cache, so it's never empty after a first successful fetch. */
  rates: RatesToBRL;
  fetchedAt: string | null;
  loading: boolean;
  /** True when the only rates available came from a cache older than the refresh window. */
  stale: boolean;
  failed: boolean;
  refresh: () => void;
}

/**
 * Shared live FX rates. Reads the localStorage cache synchronously so the
 * first render already has numbers (an offline page still converts, just with
 * an older rate, flagged via `stale`), then refreshes in the background when
 * that cache has aged out.
 */
export function useFxRates(): FxRatesResult {
  const [cached, setCached] = useState(() => readCachedRates());
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);

  const refresh = useCallback(() => {
    setLoading(true);
    setFailed(false);
    fetchRatesToBRL()
      .then((next) => setCached(next))
      .catch(() => setFailed(true))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    // Only on a cold/stale cache: converting a balance doesn't justify a
    // network call on every mount when this morning's rate is already here.
    // Deferred to a microtask because `refresh` flips `loading` synchronously,
    // which `react-hooks/set-state-in-effect` (rightly) rejects in an effect
    // body; the fetch still starts before paint.
    if (isStale(readCachedRates())) queueMicrotask(refresh);
  }, [refresh]);

  return {
    rates: cached?.rates ?? { BRL: 1 },
    fetchedAt: cached?.fetchedAt ?? null,
    loading,
    stale: isStale(cached),
    failed,
    refresh,
  };
}
