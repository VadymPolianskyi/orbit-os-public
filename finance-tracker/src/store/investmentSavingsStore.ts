import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { guardedStorage } from '../utils/guardedStorage';
import type { SyncedMonthSavings, SyncedWallet } from '../types';
import type { UsdRate } from '../utils/usdSalary';

interface InvestmentSavingsState {
  /** Keyed by 'YYYY-MM'. Mirrors what the Investment app reports; never edited here. */
  months: Record<string, SyncedMonthSavings>;
  /** Wallets known to the Investment app (id + name), for the goal-linking picker. */
  wallets: SyncedWallet[];
  lastSyncedAt: string | null;
  /** The Investment app's live USD→BRL rate, for a salary set in dollars. */
  usdRate: UsdRate | null;
  setUsdRate: (rate: UsdRate) => void;
  replaceAll: (months: SyncedMonthSavings[], wallets: SyncedWallet[]) => void;
}

/**
 * Realised savings received from the Investment app (see `SyncedMonthSavings`).
 *
 * Kept in its own store rather than merged into `savingsStore` so the plan and
 * the reality never overwrite each other: everything here is a replica of
 * another app's data and is replaced wholesale on each sync, while
 * `savingsStore` stays the hand-maintained plan. Persisted so the comparison
 * still renders when this app is opened standalone, with the Investment app
 * closed and no one pushing.
 */
export const useInvestmentSavingsStore = create<InvestmentSavingsState>()(
  persist(
    (set) => ({
      months: {},
      wallets: [],
      lastSyncedAt: null,
      usdRate: null,
      setUsdRate: (usdRate) => set({ usdRate }),
      // Wholesale replace, not merge: an edited or deleted transaction upstream
      // must be able to lower a month's figure, which a merge could never do.
      replaceAll: (months, wallets) => {
        const next: Record<string, SyncedMonthSavings> = {};
        for (const m of months) next[m.month] = m;
        set({ months: next, wallets, lastSyncedAt: new Date().toISOString() });
      },
    }),
    {
      name: 'finance-investment-savings',
      storage: createJSONStorage(() => guardedStorage),
      // No schema change yet — v1 only establishes a migrate hook for the next one.
      version: 1,
      migrate: (persisted) => persisted as InvestmentSavingsState,
    }
  )
);
