import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { guardedStorage } from '../utils/guardedStorage';
import { nanoid } from './nanoid';
import type { Debt } from '../types';

interface DebtState {
  debts: Debt[];
  addDebt: (d: Omit<Debt, 'id'>) => string;
  updateDebt: (id: string, d: Partial<Debt>) => void;
  deleteDebt: (id: string) => void;
  /** Drops a plan from every debt that counted it — called when the plan itself is deleted. */
  clearInstallmentPlanRefs: (planId: string) => void;
  importData: (debts: Debt[]) => void;
}

/**
 * Debts are pure overlay: deleting one removes the overview, never a single
 * lançamento — the payments belong to the budget, not to the debt.
 */
export const useDebtStore = create<DebtState>()(
  persist(
    (set) => ({
      debts: [],

      addDebt: (d) => {
        const id = nanoid();
        set((s) => ({ debts: [...s.debts, { ...d, id }] }));
        return id;
      },
      updateDebt: (id, d) => set((s) => ({ debts: s.debts.map((x) => (x.id === id ? { ...x, ...d } : x)) })),
      deleteDebt: (id) => set((s) => ({ debts: s.debts.filter((x) => x.id !== id) })),

      clearInstallmentPlanRefs: (planId) =>
        set((s) => ({
          debts: s.debts.map((d) =>
            d.installmentPlanIds?.includes(planId)
              ? { ...d, installmentPlanIds: d.installmentPlanIds.filter((p) => p !== planId) }
              : d
          ),
        })),

      importData: (debts) => set({ debts }),
    }),
    {
      name: 'finance-debts',
      storage: createJSONStorage(() => guardedStorage),
      // No schema change yet — v1 only establishes a migrate hook for the next one.
      version: 1,
      migrate: (persisted) => persisted as DebtState,
    }
  )
);
