import { useState, useCallback, useRef, useEffect } from 'react';
import type { AssetClass } from '../types';
import { fetchAssetNews, type NewsItem, type NewsLang } from '../utils/assetNews';
import { readCachedNews, writeCachedNews } from '../utils/newsCache';

export interface AssetNewsResult {
  items: NewsItem[];
  loading: boolean;
  // True once a fetch has actually completed (success or failure) for the
  // current symbol/lang — lets the UI tell "no cache yet, first load" apart
  // from "fetched, genuinely zero stories".
  loaded: boolean;
  // The shown `items` are a kept last-known cache, not confirmed this
  // session — same "stale" semantics as the live-price hooks.
  stale: boolean;
  error: string | null;
  refresh: () => void;
}

interface DisplayState {
  key: string;
  items: NewsItem[];
  loaded: boolean;
  stale: boolean;
  error: string | null;
}

function initialStateFor(key: string, symbol: string, lang: NewsLang): DisplayState {
  const cached = readCachedNews(symbol, lang);
  return { key, items: cached ?? [], loaded: cached != null, stale: cached != null, error: null };
}

/** Stock/Crypto only — see assetNews.ts for why no other class is offered this. */
export function useAssetNews(symbol: string, assetClass: AssetClass, lang: NewsLang): AssetNewsResult {
  const key = `${symbol}:${lang}`;
  const [loading, setLoading] = useState(false);
  const [state, setState] = useState<DisplayState>(() => initialStateFor(key, symbol, lang));

  // Switching symbol/lang must repaint from *that* combination's own cache
  // immediately, not keep showing the previous asset's headlines while the
  // new fetch is in flight. Resetting state during render (rather than in a
  // useEffect) is React's documented way to do this — it's a "key changed,
  // start over" reset, not a side effect, and it avoids the stale-props-then-
  // reset flicker a useEffect-based reset would cause.
  if (state.key !== key) {
    setState(initialStateFor(key, symbol, lang));
  }

  // Generation token: a `refresh()` triggered after the symbol/lang changes
  // must not let a slower, now-stale in-flight request overwrite it later.
  const genRef = useRef(0);

  const fetchNews = useCallback(async () => {
    if (!symbol) return;
    const myGen = ++genRef.current;
    const myKey = `${symbol}:${lang}`;
    setLoading(true);
    try {
      const fetched = await fetchAssetNews(symbol, assetClass, lang);
      if (genRef.current !== myGen) return;
      setState({ key: myKey, items: fetched, loaded: true, stale: false, error: null });
      writeCachedNews(symbol, lang, fetched);
    } catch (e) {
      if (genRef.current !== myGen) return;
      const message = e instanceof Error && e.name !== 'AbortError' ? e.message : null;
      if (message) console.warn('[AssetNews] fetch failed', e);
      // Keep whatever was already shown (fresh cache or a previous fetch) —
      // a failed request means "stale", never "empty".
      setState((prev) => ({ ...prev, key: myKey, loaded: prev.loaded || readCachedNews(symbol, lang) != null, stale: true, error: message }));
    } finally {
      if (genRef.current === myGen) setLoading(false);
    }
  }, [symbol, assetClass, lang]);

  // Fetch on mount and whenever the symbol/lang combination changes.
  // Deferred to a microtask so `fetchNews` (also exposed as the manual
  // `refresh()`) never calls setState synchronously from inside the effect
  // body — same pattern as useCryptoPrices/useStockPrices.
  useEffect(() => {
    if (!symbol) return;
    queueMicrotask(fetchNews);
  }, [symbol, fetchNews]);

  return { items: state.items, loading, loaded: state.loaded, stale: state.stale, error: state.error, refresh: fetchNews };
}
