import { create } from 'zustand';
import type { RebuildProgress, RebuildReport } from '../utils/rebuildHistory';

/**
 * Shared, NOT persisted: whether a history rebuild is running right now.
 * One place, so the automatic run and the Settings button never overlap, and
 * the Dashboard can say what's happening instead of showing a stale gap note.
 */
interface RebuildStatus {
  running: boolean;
  progress: RebuildProgress | null;
  lastReport: RebuildReport | null;
  error: string | null;
  set: (patch: Partial<Omit<RebuildStatus, 'set'>>) => void;
}

export const useRebuildStatus = create<RebuildStatus>()((set) => ({
  running: false,
  progress: null,
  lastReport: null,
  error: null,
  set: (patch) => set(patch),
}));
