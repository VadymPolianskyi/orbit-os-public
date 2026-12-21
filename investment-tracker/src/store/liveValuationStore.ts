import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { ClassAllocation } from '../selectors/portfolioSelectors';

export interface LiveValuation {
  totalValue: number;
  topAssetClass: ClassAllocation | null;
  /** Epoch ms when the Dashboard last computed this from live prices. */
  at: number;
}

interface LiveValuationState {
  live: LiveValuation | null;
  setLive: (live: LiveValuation) => void;
}

// The Dashboard is the one place that prices the whole portfolio with live
// FX/market data; it publishes the result here so ParentBridge can send the hub
// the same total the Dashboard shows, without running a second set of price
// pollers (the stock proxy is rate-limited). Persisted so a hub reload shows
// the last live total instead of the cost-based estimate while prices load.
export const useLiveValuationStore = create<LiveValuationState>()(
  persist(
    (set) => ({
      live: null,
      setLive: (live) => set({ live }),
    }),
    { name: 'investment-live-valuation', version: 1 }
  )
);
