import { useEffect, useState } from 'react';
import type { FinanceSummary } from '../types';
import { isTrustedOrigin } from '../utils/origin';

const EMPTY: FinanceSummary = {
  loaded: false,
  error: null,
  year: 0,
  month: 0,
  salary: 0,
  planned: 0,
  paid: 0,
  resto: 0,
  savingsTotal: 0,
  overdueCount: 0,
  overdueTotal: 0,
  dueCount: 0,
  byCategory: [],
  quickSpent: 0,
  daysRemaining: 0,
  dailyBudget: 0,
  history: [],
};

// finance-tracker has no backend (localStorage-only, by design), so its data
// can't be fetched cross-origin — its embedded iframe posts a summary via
// window.postMessage instead, whenever it's mounted and its data changes.
export function useFinanceBridge() {
  const [summary, setSummary] = useState<FinanceSummary>(EMPTY);

  useEffect(() => {
    function onMessage(e: MessageEvent) {
      if (!isTrustedOrigin(e.origin)) return;
      if (!e.data || e.data.source !== 'finance-tracker' || e.data.type !== 'summary') return;
      setSummary({ ...EMPTY, ...e.data.payload, loaded: true, error: null });
    }
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  return summary;
}
