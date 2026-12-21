import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { guardedStorage } from '../utils/guardedStorage';
import { nanoid } from './nanoid';
import type { InstallmentPlan } from '../types';
import { useFinancialStore } from './financialStore';

interface InstallmentState {
  plans: InstallmentPlan[];
  addPlan: (p: Omit<InstallmentPlan, 'id'>) => string;
  updatePlan: (id: string, p: Partial<InstallmentPlan>) => void;
  deletePlan: (id: string) => void;
  // Delete cascade from creditCardStore.deleteCard — otherwise the next
  // syncInstallmentEntries() would re-stamp the deleted card onto its entries.
  clearCreditCardRefs: (creditCardId: string) => void;

  // Bulk: re-tag every plan matching a category (or one specific subcategory)
  // to a different category/subcategory, so future generated entries carry it too.
  reassignCategory: (
    from: { categoryId: string; subcategoryId?: string },
    to: { categoryId: string; subcategoryId?: string }
  ) => number;
}

export const useInstallmentStore = create<InstallmentState>()(
  persist(
    (set, get) => ({
      plans: [],

      addPlan: (p) => {
        const id = nanoid();
        const plan = { ...p, id };
        set((s) => ({ plans: [...s.plans, plan] }));
        useFinancialStore.getState().syncInstallmentEntries(plan);
        return id;
      },

      updatePlan: (id, p) => {
        set((s) => ({ plans: s.plans.map((x) => (x.id === id ? { ...x, ...p } : x)) }));
        const updated = get().plans.find((x) => x.id === id);
        if (updated) useFinancialStore.getState().syncInstallmentEntries(updated);
      },

      deletePlan: (id) => {
        const plan = get().plans.find((x) => x.id === id);
        set((s) => ({ plans: s.plans.filter((x) => x.id !== id) }));
        const fin = useFinancialStore.getState();
        fin.removeInstallmentEntries(id);
        // A plan made from a card purchase: the purchase stays logged, now as a
        // plain (à vista) card charge again.
        if (plan?.purchaseEntryId) fin.updateEntry(plan.purchaseEntryId, { purchaseInstallmentPlanId: undefined });
      },

      clearCreditCardRefs: (creditCardId) =>
        set((s) => ({
          plans: s.plans.map((p) => (p.creditCardId === creditCardId ? { ...p, creditCardId: undefined } : p)),
        })),

      reassignCategory: (from, to) => {
        const matches = (p: InstallmentPlan) =>
          p.categoryId === from.categoryId &&
          (from.subcategoryId === undefined || p.subcategoryId === from.subcategoryId);
        const count = get().plans.filter(matches).length;
        set((s) => ({
          plans: s.plans.map((p) =>
            matches(p) ? { ...p, categoryId: to.categoryId, subcategoryId: to.subcategoryId } : p
          ),
        }));
        return count;
      },
    }),
    {
      name: 'finance-installments',
      storage: createJSONStorage(() => guardedStorage),
      // No schema change yet — v1 only establishes a migrate hook for the next one.
      version: 1,
      migrate: (persisted) => persisted as InstallmentState,
    }
  )
);
