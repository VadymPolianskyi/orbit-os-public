import { useEffect, useState } from 'react';
import type { InvestmentSummary } from '../types';
import { isTrustedOrigin } from '../utils/origin';

const EMPTY: InvestmentSummary = {
  loaded: false,
  error: null,
  totalValue: 0,
  topAssetClass: null,
  transactionCount: 0,
  allocation: [],
  history: [],
};

// investment-tracker has no backend (localStorage-only, by design), so its
// data can't be fetched cross-origin — its embedded iframe posts a summary
// via window.postMessage instead, whenever it's mounted and its data changes.
export function useInvestmentBridge() {
  const [summary, setSummary] = useState<InvestmentSummary>(EMPTY);

  useEffect(() => {
    function onMessage(e: MessageEvent) {
      if (!isTrustedOrigin(e.origin)) return;
      if (!e.data || e.data.source !== 'orbit-investment' || e.data.type !== 'summary') return;
      setSummary({ ...EMPTY, ...e.data.payload, loaded: true, error: null });
    }
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  return summary;
}
