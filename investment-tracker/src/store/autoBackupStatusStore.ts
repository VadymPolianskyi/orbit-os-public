import { create } from 'zustand';

/**
 * Shared, NOT persisted: how the automatic backups are doing. `shrunk` is the
 * one that needs the user — the data has far fewer transactions than the newest
 * backup, so automatic backups are paused rather than continue from what may be
 * a lost-data state.
 */
interface AutoBackupStatus {
  /** ISO time of the last backup written or confirmed up to date this session. */
  lastOkAt: string | null;
  error: string | null;
  shrunk: { previous: number; current: number } | null;
  set: (patch: Partial<Omit<AutoBackupStatus, 'set'>>) => void;
}

export const useAutoBackupStatus = create<AutoBackupStatus>()((set) => ({
  lastOkAt: null,
  error: null,
  shrunk: null,
  set: (patch) => set(patch),
}));
