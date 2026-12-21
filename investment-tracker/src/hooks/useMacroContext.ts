import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchBrazilMacro, type BrazilMacro } from '../utils/macro/brazil';
import { fetchUsMacro, type UsMacro } from '../utils/macro/us';
import type { Market } from '../utils/macro/signals';
import { getTodayISO } from '../utils/dateUtils';

const CACHE_KEY = 'investment-macro-cache';
// These figures move once a day at most (yields) or once a month (CPI, IPCA).
// The US refresh is spaced further apart because the keyless BLS API allows
// 25 requests a day per IP, and one refresh spends three.
const MAX_AGE_MS: Record<Market, number> = { BR: 60 * 60_000, US: 4 * 60 * 60_000 };

export type MacroData = { BR: BrazilMacro; US: UsMacro };
type Entry<M extends Market> = { data: MacroData[M]; fetchedAt: number };
type Cache = { [M in Market]?: Entry<M> };

function readCache(): Cache {
  try {
    return JSON.parse(localStorage.getItem(CACHE_KEY) ?? '{}') as Cache;
  } catch {
    return {};
  }
}

function writeCache(cache: Cache) {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(cache));
  } catch {
    // storage full / disabled — the in-memory copy still works
  }
}

/** Keeps a previously known field when a refresh couldn't load it. */
function mergeKnown<T extends object>(prev: T | undefined, next: T): T {
  if (!prev) return next;
  const out = { ...prev } as Record<string, unknown>;
  for (const [k, v] of Object.entries(next)) if (v !== undefined) out[k] = v;
  return out as T;
}

/**
 * Macro context for one market (Brazil or the US). Paints from the
 * localStorage cache at once, refetches when it's older than MAX_AGE_MS, and
 * never blanks a figure a refresh failed to load.
 */
export function useMacroContext<M extends Market>(market: M | null) {
  const [cache, setCache] = useState<Cache>(readCache);
  const [loading, setLoading] = useState(false);
  const inFlight = useRef<Set<Market>>(new Set());

  const refresh = useCallback((m: Market) => {
    if (inFlight.current.has(m)) return;
    inFlight.current.add(m);
    setLoading(true);
    const today = getTodayISO();
    const load: Promise<BrazilMacro | UsMacro> = m === 'BR' ? fetchBrazilMacro(today) : fetchUsMacro(today);
    load
      .then((data) => {
        setCache((prev) => {
          const next = { ...prev, [m]: { data: mergeKnown(prev[m]?.data as object | undefined, data), fetchedAt: Date.now() } } as Cache;
          writeCache(next);
          return next;
        });
      })
      .catch((e) => console.warn('[Macro] refresh failed', e))
      .finally(() => {
        inFlight.current.delete(m);
        setLoading(inFlight.current.size > 0);
      });
  }, []);

  const entry = market ? (cache[market] as Entry<M> | undefined) : undefined;
  const fetchedAt = entry?.fetchedAt ?? 0;

  useEffect(() => {
    if (!market) return;
    if (Date.now() - fetchedAt < MAX_AGE_MS[market]) return;
    // Deferred a tick so the fetch's setState isn't synchronous inside the effect.
    const t = setTimeout(() => refresh(market), 0);
    return () => clearTimeout(t);
  }, [market, fetchedAt, refresh]);

  return {
    data: entry?.data as MacroData[M] | undefined,
    fetchedAt: entry?.fetchedAt ?? null,
    loading,
    refresh: () => market && refresh(market),
  };
}
