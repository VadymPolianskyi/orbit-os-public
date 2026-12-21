import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { defaultIncluded, type DashboardCardId, type DashboardOverrides } from '../selectors/dashboardConfig';
import type { AssetClass } from '../types';

interface DashboardConfigState {
  overrides: DashboardOverrides;
  /** Include/exclude one asset for a card; stores nothing when it equals the card's default. */
  setIncluded: (card: DashboardCardId, assetId: string, assetClass: AssetClass, include: boolean) => void;
  resetCard: (card: DashboardCardId) => void;
}

export const useDashboardConfigStore = create<DashboardConfigState>()(
  persist(
    (set) => ({
      overrides: {},
      setIncluded: (card, assetId, assetClass, include) =>
        set((s) => {
          const cardOverrides = { ...(s.overrides[card] ?? {}) };
          if (include === defaultIncluded(card, assetClass)) delete cardOverrides[assetId];
          else cardOverrides[assetId] = include;
          return { overrides: { ...s.overrides, [card]: cardOverrides } };
        }),
      resetCard: (card) =>
        set((s) => {
          const next = { ...s.overrides };
          delete next[card];
          return { overrides: next };
        }),
    }),
    { name: 'investment-dashboard-config', version: 1 }
  )
);
