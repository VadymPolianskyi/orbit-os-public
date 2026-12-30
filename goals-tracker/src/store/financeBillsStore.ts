import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { FinanceBill } from '../utils/hobbyBills';

// What Finança last said about its recurring payments (bridge/FinanceBridge.tsx). This browser's
// copy only, not synced: Finança says it again each time the hub opens.

export interface FinanceCategory {
  id: string;
  name: string;
}

interface FinanceBillsState {
  bills: FinanceBill[];
  categories: FinanceCategory[];
  /** Finança has answered since this page opened, so changes reach it now. */
  connected: boolean;
  receive: (bills: FinanceBill[], categories: FinanceCategory[]) => void;
}

export const useFinanceBillsStore = create<FinanceBillsState>()(
  persist(
    (set) => ({
      bills: [],
      categories: [],
      connected: false,
      receive: (bills, categories) => set({ bills, categories, connected: true }),
    }),
    { name: 'goals-finance-bills', version: 1, partialize: ({ bills, categories }) => ({ bills, categories }) }
  )
);
