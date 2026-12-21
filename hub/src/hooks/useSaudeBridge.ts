import { useEffect, useState } from 'react';
import type { SaudeSummary } from '../types';
import { isTrustedOrigin } from '../utils/origin';

const EMPTY: SaudeSummary = {
  loaded: false,
  total: 0,
  expiredCount: 0,
  expiringCount: 0,
  nextExpiring: null,
  needsReviewCount: 0,
  pendingCount: 0,
  documentCount: 0,
  nextFollowUp: null,
  packageCount: 0,
  expiringList: [],
};

// Saúde has its own server, but only its own frontend talks to it — the hub
// gets the summary the same way as finance/investment/fitness/goals: a
// postMessage push from the always-mounted iframe.
export function useSaudeBridge() {
  const [summary, setSummary] = useState<SaudeSummary>(EMPTY);

  useEffect(() => {
    function onMessage(e: MessageEvent) {
      if (!isTrustedOrigin(e.origin)) return;
      if (!e.data || e.data.source !== 'orbit-saude' || e.data.type !== 'summary') return;
      setSummary({ ...EMPTY, ...e.data.payload, loaded: true });
    }
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  return summary;
}
