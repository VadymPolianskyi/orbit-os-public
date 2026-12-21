import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { queueReducer, type SalaryReceipt, type SyncTarget } from '../components/income/salaryReceiptQueue';

export type { SyncTarget, SalaryReceipt };

interface SyncSettingsState {
  // Wallet + Cash asset to deposit into whenever Finance syncs a salary
  // receipt — asked once, then remembered for every future receipt.
  salarySyncTarget: SyncTarget | null;
  // Receipts that arrived before `salarySyncTarget` was chosen. Persisted so
  // cancelling the setup modal (or reloading) never loses one; drained all
  // at once when the setup is confirmed.
  pendingSalaryReceipts: SalaryReceipt[];
  setSalarySyncTarget: (target: SyncTarget) => void;
  enqueueSalaryReceipt: (receipt: SalaryReceipt) => void;
  removeSalaryReceipts: (ids: string[]) => void;
}

export const useSyncSettingsStore = create<SyncSettingsState>()(
  persist(
    (set) => ({
      salarySyncTarget: null,
      pendingSalaryReceipts: [],
      setSalarySyncTarget: (target) => set({ salarySyncTarget: target }),
      enqueueSalaryReceipt: (receipt) =>
        set((s) => ({ pendingSalaryReceipts: queueReducer(s.pendingSalaryReceipts, { type: 'enqueue', receipt }) })),
      removeSalaryReceipts: (ids) =>
        set((s) => ({ pendingSalaryReceipts: queueReducer(s.pendingSalaryReceipts, { type: 'remove', ids }) })),
    }),
    {
      name: 'investment-sync-settings',
      // v1: added pendingSalaryReceipts (v0 only had salarySyncTarget).
      version: 1,
      migrate: (persisted, version) => {
        const state = (persisted ?? {}) as Partial<SyncSettingsState>;
        if (version < 1) return { ...state, pendingSalaryReceipts: [] } as SyncSettingsState;
        return state as SyncSettingsState;
      },
      partialize: (s) => ({ salarySyncTarget: s.salarySyncTarget, pendingSalaryReceipts: s.pendingSalaryReceipts }),
    }
  )
);
