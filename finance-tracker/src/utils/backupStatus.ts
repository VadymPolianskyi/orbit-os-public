import { useSyncExternalStore } from 'react';
import type { BackupOutcome } from './backupClient';

// What the sidebar's backup indicator shows. Module state rather than a persisted
// store: it describes *this session's* connection to the backup endpoint, and
// "unknown until the first attempt" is the honest starting point.

export type BackupHealth = 'unknown' | 'ok' | 'unavailable' | 'error';

export interface BackupStatusState {
  health: BackupHealth;
  /** When the server last confirmed it holds this exact data (saved or already identical). */
  lastConfirmedAt: number | null;
  /** When it last wrote a new file. */
  lastSavedAt: number | null;
}

let state: BackupStatusState = { health: 'unknown', lastConfirmedAt: null, lastSavedAt: null };
const listeners = new Set<() => void>();

function set(next: BackupStatusState) {
  state = next;
  listeners.forEach((l) => l());
}

export function recordOutcome(outcome: BackupOutcome, now = Date.now()): void {
  if (!outcome.ok) {
    set({ ...state, health: outcome.kind });
    return;
  }
  // An empty state is not a failure, but it confirms nothing either.
  if (outcome.reason === 'empty') return;
  set({ health: 'ok', lastConfirmedAt: now, lastSavedAt: outcome.saved ? now : state.lastSavedAt });
}

export function getBackupStatus(): BackupStatusState {
  return state;
}

export function resetBackupStatus(): void {
  set({ health: 'unknown', lastConfirmedAt: null, lastSavedAt: null });
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

export function useBackupStatus(): BackupStatusState {
  return useSyncExternalStore(subscribe, getBackupStatus);
}
