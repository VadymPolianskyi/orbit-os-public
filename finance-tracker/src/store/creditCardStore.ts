import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { guardedStorage } from '../utils/guardedStorage';
import { nanoid } from './nanoid';
import type { CreditCard } from '../types';
import { useFinancialStore } from './financialStore';
import { useTemplateStore } from './templateStore';
import { useInstallmentStore } from './installmentStore';

interface CreditCardState {
  cards: CreditCard[];
  addCard: (c: Omit<CreditCard, 'id'>) => string;
  updateCard: (id: string, c: Partial<CreditCard>) => void;
  // Also clears creditCardId/linkedCreditCardId everywhere the card is referenced
  // (entries, templates, installment plans) — entries themselves are kept.
  deleteCard: (id: string) => void;
  getCardById: (id: string) => CreditCard | undefined;
}

export const useCreditCardStore = create<CreditCardState>()(
  persist(
    (set, get) => ({
      cards: [],
      addCard: (c) => {
        const id = nanoid();
        set((s) => ({ cards: [...s.cards, { ...c, id }] }));
        return id;
      },
      updateCard: (id, c) =>
        set((s) => ({ cards: s.cards.map((x) => (x.id === id ? { ...x, ...c } : x)) })),
      deleteCard: (id) => {
        set((s) => ({ cards: s.cards.filter((x) => x.id !== id) }));
        useFinancialStore.getState().clearCreditCardRefs(id);
        useTemplateStore.getState().clearCreditCardRefs(id);
        useInstallmentStore.getState().clearCreditCardRefs(id);
      },
      getCardById: (id) => get().cards.find((c) => c.id === id),
    }),
    {
      name: 'finance-credit-cards',
      storage: createJSONStorage(() => guardedStorage),
      // No schema change yet — v1 only establishes a migrate hook for the next one.
      version: 1,
      migrate: (persisted) => persisted as CreditCardState,
    }
  )
);
