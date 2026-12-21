import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { PlanCurrencyInputs } from '../selectors/walletPerformance';

export type { PlanCurrencyInputs };

export interface WalletPlanInputs {
  /** Wallet id, plus `:<caixinha>` when a caixinha was picked. */
  scopeKey: string;
  /** "XP", "NuBank · Carro". */
  label: string;
  /** Where the figures were computed — the Plan page links back to refresh them. */
  sourceHref: string;
  /** ISO date of the last refresh. */
  updatedAt: string;
  nativeCurrency: string | null;
  byCurrency: Record<string, PlanCurrencyInputs>;
}

interface WalletPlanState {
  byScope: Record<string, WalletPlanInputs>;
  publish: (inputs: WalletPlanInputs) => void;
}

// The wallet return card is the one place that prices a wallet with live
// quotes and its own return history; it publishes the planner's inputs here so
// the Plan page (`/plan`) can project without a second set of price pollers.
// Same pattern as liveValuationStore. Derived data: not part of the backup.
export const useWalletPlanStore = create<WalletPlanState>()(
  persist(
    (set) => ({
      byScope: {},
      publish: (inputs) => set((s) => ({ byScope: { ...s.byScope, [inputs.scopeKey]: inputs } })),
    }),
    { name: 'investment-wallet-plan-inputs', version: 1 },
  ),
);
