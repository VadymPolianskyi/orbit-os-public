import type { FinanceSummary } from '../types';
import { useSummaryBridge } from './useSummaryBridge';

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
export const useFinanceBridge = () => useSummaryBridge<FinanceSummary>('finance', 'finance-tracker', EMPTY);
