import { useEffect, useState } from 'react';
import type { AppId } from '../types';
import { isTrustedOrigin } from '../utils/origin';
import { loadSummary, onSummariesCleared, saveSummary } from '../utils/summaryCache';

/** A saved summary still not replaced by then: the app isn't answering, so stop showing it as current. */
export const CACHED_SUMMARY_MS = 15_000;

/**
 * An embedded app's summary. Its data can't be fetched cross-origin, so its iframe posts a
 * summary (`{source, type:'summary', payload}`) whenever it is mounted and its data changes.
 * Until the first one arrives, today's last known summary is shown (utils/summaryCache.ts).
 */
export function useSummaryBridge<S extends { loaded: boolean }>(app: AppId, source: string, empty: S): S {
  const [{ summary, cached }, setState] = useState(() => {
    const saved = loadSummary(app);
    return saved ? { summary: { ...empty, ...saved, loaded: true }, cached: true } : { summary: empty, cached: false };
  });

  useEffect(() => {
    function onMessage(e: MessageEvent) {
      if (!isTrustedOrigin(e.origin)) return;
      if (!e.data || e.data.source !== source || e.data.type !== 'summary') return;
      setState({ summary: { ...empty, ...e.data.payload, loaded: true }, cached: false });
      saveSummary(app, e.data.payload);
    }
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [app, source, empty]);

  useEffect(() => {
    if (!cached) return;
    const drop = () => setState((s) => (s.cached ? { summary: empty, cached: false } : s));
    const timer = setTimeout(drop, CACHED_SUMMARY_MS);
    const off = onSummariesCleared(drop);
    return () => {
      clearTimeout(timer);
      off();
    };
  }, [cached, empty]);

  return summary;
}
