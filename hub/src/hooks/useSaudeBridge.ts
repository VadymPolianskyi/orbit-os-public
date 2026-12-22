import type { SaudeSummary } from '../types';
import { useSummaryBridge } from './useSummaryBridge';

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
export const useSaudeBridge = () => useSummaryBridge<SaudeSummary>('saude', 'orbit-saude', EMPTY);
