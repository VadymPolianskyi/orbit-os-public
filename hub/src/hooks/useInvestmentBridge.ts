import type { InvestmentSummary } from '../types';
import { useSummaryBridge } from './useSummaryBridge';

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
export const useInvestmentBridge = () => useSummaryBridge<InvestmentSummary>('investment', 'orbit-investment', EMPTY);
