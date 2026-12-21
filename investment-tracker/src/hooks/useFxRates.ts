import { useState, useEffect } from 'react';
import { fetchFxRateToUSD, FX_LOOKUP_CURRENCIES } from '../utils/fxRates';
import { getTodayISO } from '../utils/dateUtils';
import { t } from '../i18n';

export type FxRateMap = Record<string, number>;

export interface FxRatesResult {
  rates: FxRateMap;
  loading: boolean;
  error: string | null;
}

// FX moves slowly (the feed itself only publishes once a day), so this just
// needs to catch a date rollover in a long-open tab — nowhere near crypto's
// 60s polling cadence. fetchFxRateToUSD keeps today's ('@latest') rate in
// memory with the same 10-minute TTL — never in localStorage — so each tick
// here really does pick up a fresh rate.
const REFRESH_MS = 10 * 60_000;

/**
 * Live USD rate for every fiat currency this app treats as a "cash" asset —
 * BRL/EUR/CHF/UAH via a daily FX feed, USD/USDT fixed at 1. Used to give
 * currency-denominated holdings (e.g. a BRL cash sweep sitting inside a Stock
 * wallet) a real current price instead of always showing "—".
 */
export function useFxRates(): FxRatesResult {
  const [rates, setRates] = useState<FxRateMap>({ USD: 1, USDT: 1 });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function fetchRates() {
      setLoading(true);
      setError(null);
      const today = getTodayISO();
      const results = await Promise.all(
        FX_LOOKUP_CURRENCIES.map(async (currency) => {
          try {
            return [currency, await fetchFxRateToUSD(currency, today)] as const;
          } catch (e) {
            console.warn('[FxRates] lookup failed for', currency, e);
            return [currency, null] as const;
          }
        })
      );
      if (cancelled) return;
      const anyFailed = results.some(([, rate]) => rate === null);
      if (anyFailed) setError(t('b-misc2.fx'));
      setRates((prev) => {
        const next = { ...prev };
        for (const [currency, rate] of results) {
          if (rate !== null) next[currency] = rate;
        }
        return next;
      });
      setLoading(false);
    }

    fetchRates();
    const interval = setInterval(fetchRates, REFRESH_MS);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, []);

  return { rates, loading, error };
}
