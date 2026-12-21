import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { nanoid } from './nanoid';
import type { Transaction } from '../types';
import { t } from '../i18n';

interface TransactionState {
  transactions: Transaction[];
  addTransaction: (data: Omit<Transaction, 'id'>) => Transaction;
  updateTransaction: (id: string, data: Partial<Omit<Transaction, 'id'>>) => void;
  deleteTransaction: (id: string) => void;
  /** Deletes a transaction together with every row sharing its linkGroupId (auto cash/commission legs). */
  deleteTransactionWithLinked: (id: string) => void;
  importTransactions: (items: Transaction[]) => void;
  /** Puts every transaction of a caixinha back on its wallet's main balance (used when a caixinha is deleted — no money is lost, only the label). */
  clearCaixinha: (walletId: string, caixinhaId: string) => void;
}

export const useTransactionStore = create<TransactionState>()(
  persist(
    (set, get) => ({
      transactions: [],
      addTransaction: (data) => {
        const transaction: Transaction = { id: nanoid(), ...data };
        set({ transactions: [...get().transactions, transaction] });
        return transaction;
      },
      updateTransaction: (id, data) => {
        set({
          transactions: get().transactions.map((t) => (t.id === id ? { ...t, ...data } : t)),
        });
      },
      deleteTransaction: (id) => {
        set({ transactions: get().transactions.filter((t) => t.id !== id) });
      },
      deleteTransactionWithLinked: (id) => {
        const ids = new Set(linkedGroupIds(get().transactions, id));
        set({ transactions: get().transactions.filter((t) => !ids.has(t.id)) });
      },
      importTransactions: (items) => {
        set({ transactions: [...get().transactions, ...items] });
      },
      clearCaixinha: (walletId, caixinhaId) => {
        set({
          transactions: get().transactions.map((t) => {
            if (t.walletId !== walletId || t.caixinhaId !== caixinhaId) return t;
            const rest = { ...t };
            delete rest.caixinhaId;
            return rest;
          }),
        });
      },
    }),
    {
      name: 'investment-transactions',
      // v1: first explicit version — same shape as the unversioned (v0) blobs,
      // so migrate is identity. Bump + transform here on any future shape change.
      version: 1,
      migrate: (persisted) => persisted as TransactionState,
    }
  )
);

/** Ids of the transaction and every other row in its auto-settle link group. */
export function linkedGroupIds(transactions: Transaction[], id: string): string[] {
  const target = transactions.find((t) => t.id === id);
  if (!target) return [];
  if (!target.linkGroupId) return [id];
  return transactions.filter((t) => t.linkGroupId === target.linkGroupId).map((t) => t.id);
}

/** Suffix for a delete confirmation, e.g. " (and its 2 linked cash/commission rows)". */
export function linkedRowsNote(id: string): string {
  const extra = linkedGroupIds(useTransactionStore.getState().transactions, id).length - 1;
  return extra > 0 ? t('tx.linkedRows', { count: extra }) : '';
}
