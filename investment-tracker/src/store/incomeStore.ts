import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { nanoid } from './nanoid';

export interface IncomeRecord {
  id: string;
  month: string;    // YYYY-MM
  amountUSD: number;
  note?: string;
}

interface IncomeState {
  records: IncomeRecord[];
  addRecord: (data: Omit<IncomeRecord, 'id'>) => void;
  updateRecord: (id: string, data: Partial<Omit<IncomeRecord, 'id'>>) => void;
  removeRecord: (id: string) => void;
}

export const useIncomeStore = create<IncomeState>()(
  persist(
    (set) => ({
      records: [],
      addRecord: (data) =>
        set((s) => ({ records: [...s.records, { ...data, id: nanoid() }] })),
      updateRecord: (id, data) =>
        set((s) => ({
          records: s.records.map((r) => (r.id === id ? { ...r, ...data } : r)),
        })),
      removeRecord: (id) =>
        set((s) => ({ records: s.records.filter((r) => r.id !== id) })),
    }),
    {
      name: 'investment-income',
      // v1: first explicit version — same shape as the unversioned (v0) blobs,
      // so migrate is identity. Bump + transform here on any future shape change.
      version: 1,
      migrate: (persisted) => persisted as IncomeState,
    }
  )
);
