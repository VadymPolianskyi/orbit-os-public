import { useSyncExternalStore } from 'react';
import { fitnessSync } from './appSync';
import type { SyncStatus } from './syncClient';

export function useSyncStatus(): SyncStatus {
  return useSyncExternalStore(fitnessSync.subscribe, fitnessSync.getStatus);
}

/** True while showing the other person's data: nothing on screen can be changed. */
export function useReadOnly(): boolean {
  return useSyncStatus().readOnly;
}
