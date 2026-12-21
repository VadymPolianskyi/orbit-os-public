import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchFxQuotes, FX_PAIRS, LIVE_MAX_AGE_MS, newerQuote, type FxPair, type FxQuote } from '../utils/liveFxQuotes';

// AwesomeAPI caches for ~5 min on its side; polling faster than this buys nothing
// and eats into its keyless rate limit.
const POLL_MS = 60_000;
const CACHE_KEY = 'investment-live-fx-quotes';

type Quotes = Partial<Record<FxPair, FxQuote>>;

function readCache(): Quotes {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    const cached = raw ? (JSON.parse(raw) as Quotes) : {};
    // A quote saved as live an hour ago isn't live now.
    for (const q of Object.values(cached)) if (q && Date.now() - q.quotedAt > LIVE_MAX_AGE_MS) q.live = false;
    return cached;
  } catch {
    return {};
  }
}

/**
 * Live USD→BRL / USD→UAH. Seeds from the last cached quotes so the strip paints
 * immediately, polls every minute (and on tab focus), and never replaces a known
 * quote with nothing when a fetch fails — it marks the state `stale` instead.
 */
export function useLiveFxQuotes() {
  const [quotes, setQuotes] = useState<Quotes>(readCache);
  const [stale, setStale] = useState(true);
  const [loading, setLoading] = useState(false);
  const generation = useRef(0);

  const refresh = useCallback(() => {
    const gen = ++generation.current;
    setLoading(true);
    fetchFxQuotes()
      .then((fresh) => {
        if (gen !== generation.current) return;
        const complete = FX_PAIRS.every((p) => fresh[p]);
        setStale(!complete);
        setQuotes((prev) => {
          // Per pair, the newer quote wins: a refresh that only reached the
          // daily fallback must not replace a fresher intraday quote.
          const next: Quotes = { ...prev };
          for (const pair of FX_PAIRS) {
            const q = newerQuote(prev[pair], fresh[pair]);
            if (q) next[pair] = Date.now() - q.quotedAt > LIVE_MAX_AGE_MS ? { ...q, live: false } : q;
          }
          try {
            localStorage.setItem(CACHE_KEY, JSON.stringify(next));
          } catch {
            // storage full / disabled — the in-memory copy still works
          }
          return next;
        });
      })
      .finally(() => {
        if (gen === generation.current) setLoading(false);
      });
  }, []);

  useEffect(() => {
    // Deferred a tick so the first fetch's setState isn't synchronous inside the effect.
    const first = setTimeout(refresh, 0);
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') refresh();
    }, POLL_MS);
    const onVisible = () => {
      if (document.visibilityState === 'visible') refresh();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [refresh]);

  return { quotes, stale, loading, refresh };
}
