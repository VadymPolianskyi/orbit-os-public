import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { guardedStorage } from '../utils/guardedStorage';
import { nanoid } from './nanoid';
import type { Vehicle, VehicleExpense } from '../types';

interface VehicleState {
  vehicles: Vehicle[];
  expenses: VehicleExpense[];
  addVehicle: (v: Omit<Vehicle, 'id'>) => string;
  updateVehicle: (id: string, v: Partial<Vehicle>) => void;
  /** Deletes the vehicle and its own expenses. Linked budget lançamentos are not touched. */
  deleteVehicle: (id: string) => void;
  addOdometerReading: (vehicleId: string, date: string, km: number) => void;
  addExpense: (e: Omit<VehicleExpense, 'id'>) => string;
  updateExpense: (id: string, e: Partial<VehicleExpense>) => void;
  deleteExpense: (id: string) => void;
  /** Unlinks expenses from a budget entry that was deleted — the expense itself stays. */
  clearEntryRefs: (entryId: string) => void;
  importData: (vehicles: Vehicle[], expenses: VehicleExpense[]) => void;
}

/**
 * The Garagem's own ledger. Deliberately independent of the budget: it never
 * imports financialStore (which imports this, for clearEntryRefs). Anything
 * that touches both lives in vehicleBudgetLink.ts.
 */
export const useVehicleStore = create<VehicleState>()(
  persist(
    (set) => ({
      vehicles: [],
      expenses: [],

      addVehicle: (v) => {
        const id = nanoid();
        set((s) => ({ vehicles: [...s.vehicles, { ...v, id }] }));
        return id;
      },
      updateVehicle: (id, v) => set((s) => ({ vehicles: s.vehicles.map((x) => (x.id === id ? { ...x, ...v } : x)) })),
      deleteVehicle: (id) =>
        set((s) => ({
          vehicles: s.vehicles.filter((x) => x.id !== id),
          expenses: s.expenses.filter((e) => e.vehicleId !== id),
        })),
      addOdometerReading: (vehicleId, date, km) =>
        set((s) => ({
          vehicles: s.vehicles.map((v) =>
            v.id === vehicleId ? { ...v, odometerLog: [...(v.odometerLog ?? []), { date, km }] } : v
          ),
        })),

      addExpense: (e) => {
        const id = nanoid();
        set((s) => ({ expenses: [...s.expenses, { ...e, id }] }));
        return id;
      },
      updateExpense: (id, e) => set((s) => ({ expenses: s.expenses.map((x) => (x.id === id ? { ...x, ...e } : x)) })),
      deleteExpense: (id) => set((s) => ({ expenses: s.expenses.filter((x) => x.id !== id) })),
      clearEntryRefs: (entryId) =>
        set((s) =>
          s.expenses.some((e) => e.linkedEntryId === entryId)
            ? { expenses: s.expenses.map((e) => (e.linkedEntryId === entryId ? { ...e, linkedEntryId: undefined } : e)) }
            : s
        ),
      importData: (vehicles, expenses) => set({ vehicles, expenses }),
    }),
    {
      name: 'finance-vehicles',
      storage: createJSONStorage(() => guardedStorage),
      // No schema change yet — v1 only establishes a migrate hook for the next one.
      version: 1,
      migrate: (persisted) => persisted as VehicleState,
    }
  )
);
