import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { guardedStorage } from '../utils/guardedStorage';
import { nanoid } from './nanoid';
import { getTodayISO } from '../utils/dateUtils';
import type { ShoppingItem } from '../types';

export type NewShoppingItem = Omit<ShoppingItem, 'id' | 'createdAt' | 'status'> & { createdAt?: string };

interface ShoppingState {
  items: ShoppingItem[];
  addItem: (item: NewShoppingItem) => string;
  updateItem: (id: string, patch: Partial<ShoppingItem>) => void;
  deleteItem: (id: string) => void;
  /** Closes an item: what it cost, when, and (optionally) the lançamento that paid for it. */
  markBought: (id: string, p: { amount: number; date: string; entryId?: string }) => void;
  /** Back onto the list — clears every bought field. */
  reopen: (id: string) => void;
  /** Off the list without buying ("não precisa mais"); kept for history. */
  dropItem: (id: string) => void;
  linkEntry: (ids: string[], entryId: string) => void;
  unlinkEntry: (id: string) => void;
  /** Called when a lançamento is deleted: items stay bought, with their frozen amount. */
  clearEntryRefs: (entryId: string) => void;
  importData: (items: ShoppingItem[]) => void;
}

const patchOne = (items: ShoppingItem[], id: string, patch: Partial<ShoppingItem>) =>
  items.map((x) => (x.id === id ? { ...x, ...patch } : x));

export const useShoppingStore = create<ShoppingState>()(
  persist(
    (set) => ({
      items: [],

      addItem: (item) => {
        const id = nanoid();
        set((s) => ({ items: [...s.items, { ...item, id, createdAt: item.createdAt ?? getTodayISO(), status: 'open' }] }));
        return id;
      },
      updateItem: (id, patch) => set((s) => ({ items: patchOne(s.items, id, patch) })),
      deleteItem: (id) => set((s) => ({ items: s.items.filter((x) => x.id !== id) })),

      markBought: (id, { amount, date, entryId }) =>
        set((s) => ({
          items: patchOne(s.items, id, { status: 'bought', actualAmount: amount, boughtDate: date, linkedEntryId: entryId }),
        })),
      reopen: (id) =>
        set((s) => ({
          items: patchOne(s.items, id, { status: 'open', actualAmount: undefined, boughtDate: undefined, linkedEntryId: undefined }),
        })),
      dropItem: (id) => set((s) => ({ items: patchOne(s.items, id, { status: 'dropped' }) })),

      linkEntry: (ids, entryId) =>
        set((s) => ({ items: s.items.map((x) => (ids.includes(x.id) ? { ...x, linkedEntryId: entryId } : x)) })),
      unlinkEntry: (id) => set((s) => ({ items: patchOne(s.items, id, { linkedEntryId: undefined }) })),
      clearEntryRefs: (entryId) =>
        set((s) =>
          s.items.some((x) => x.linkedEntryId === entryId)
            ? { items: s.items.map((x) => (x.linkedEntryId === entryId ? { ...x, linkedEntryId: undefined } : x)) }
            : s
        ),

      importData: (items) => set({ items }),
    }),
    {
      name: 'finance-shopping',
      storage: createJSONStorage(() => guardedStorage),
      // No schema change yet — v1 only establishes a migrate hook for the next one.
      version: 1,
      migrate: (persisted) => persisted as ShoppingState,
    }
  )
);
