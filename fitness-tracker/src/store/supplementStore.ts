import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { nanoid } from './nanoid';
import type { SupplementEntry } from '../types';

interface SupplementState {
  entries: SupplementEntry[];
  addEntry: (data: Omit<SupplementEntry, 'id'>) => void;
  updateEntry: (id: string, data: Partial<Omit<SupplementEntry, 'id'>>) => void;
  deleteEntry: (id: string) => void;
}

/**
 * v0 → v1: identity. The shape hasn't changed — v1 only starts versioning the
 * store so a future shape change has a baseline to migrate from.
 */
export function migrateSupplements(persisted: unknown): unknown {
  return persisted;
}

export const useSupplementStore = create<SupplementState>()(
  persist(
    (set, get) => ({
      entries: [],
      addEntry: (data) => {
        set({ entries: [...get().entries, { id: nanoid(), ...data }] });
      },
      updateEntry: (id, data) => {
        set({ entries: get().entries.map((e) => (e.id === id ? { ...e, ...data } : e)) });
      },
      deleteEntry: (id) => {
        set({ entries: get().entries.filter((e) => e.id !== id) });
      },
    }),
    {
      name: 'fitness-supplements',
      version: 1,
      migrate: migrateSupplements,
    }
  )
);
