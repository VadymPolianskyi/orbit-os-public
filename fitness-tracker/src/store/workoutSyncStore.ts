import { create } from 'zustand';

export type WorkoutSyncStatus = 'idle' | 'connected' | 'offline';

interface WorkoutSyncState {
  status: WorkoutSyncStatus;
  lastSyncedAt: string | null;
  setStatus: (status: WorkoutSyncStatus) => void;
  setLastSyncedAt: (iso: string) => void;
}

// Ephemeral, in-memory only — not persisted. Reflects whether the local Apple
// Health sync server (fitness-tracker/server) was reachable on the last poll;
// see src/hooks/useWorkoutSync.ts.
export const useWorkoutSyncStore = create<WorkoutSyncState>()((set) => ({
  status: 'idle',
  lastSyncedAt: null,
  setStatus: (status) => set({ status }),
  setLastSyncedAt: (iso) => set({ lastSyncedAt: iso }),
}));
