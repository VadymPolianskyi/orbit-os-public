// Fitness's sync setup: one document PER PERSON. You open your own; the sidebar switch
// shows the other person's, view only. See src/sync/syncClient.ts and root CLAUDE.md
// § Accounts and sync.
import { createSyncClient, type SyncClient, type SyncStatus } from './syncClient';
import { isParked } from '../shell/parked';

/** Every persisted store of this app (CLAUDE.md § Zustand stores). Photos stay on the device. */
export const FITNESS_SYNC_KEYS = [
  'fitness-food',
  'fitness-workouts',
  'fitness-body',
  'fitness-supplements',
  'fitness-goals',
  'fitness-recipes',
];

/** Off only when VITE_SYNC=off (the app then runs from browser storage alone, as before). */
export const SYNC_ENABLED = import.meta.env.VITE_SYNC !== 'off';

/**
 * Apple Health workouts come from ONE iPhone Shortcut, so they belong to one person:
 * only that person's app polls the queue (fitness-tracker/server checks it too).
 */
export const WORKOUT_SYNC_PERSON: string = import.meta.env.VITE_WORKOUT_SYNC_PERSON || 'vadym';
/** Saúde's dose personalisation reads the household's first person: the same one. */
export const BODY_PROFILE_PERSON: string = WORKOUT_SYNC_PERSON;

/** Per tab (sessionStorage), so a reload keeps the view but a new tab opens your own data. */
export const VIEW_KEY = 'orbit-fitness-view';

export function viewedPerson(storage: Pick<Storage, 'getItem'> | undefined = globalThis.sessionStorage): string | null {
  try {
    return storage?.getItem(VIEW_KEY) || null;
  } catch {
    return null;
  }
}

/** Dev only: `?as=joyce` (remembered in localStorage) makes this tab act as Joyce. */
export function devUserOverride(): string | null {
  if (!import.meta.env.DEV || typeof window === 'undefined') return null;
  try {
    const fromUrl = new URLSearchParams(window.location.search).get('as');
    if (fromUrl) localStorage.setItem('orbit-dev-user', fromUrl);
    return localStorage.getItem('orbit-dev-user');
  } catch {
    return null;
  }
}

export const fitnessSync = createSyncClient({
  app: 'fitness',
  isParked,
  kind: 'person',
  keys: FITNESS_SYNC_KEYS,
  viewScope: viewedPerson(),
  allowAdopt: false, // data is on the server; never upload a browser copy again (see syncClient.ts)
  devUser: devUserOverride(),
});

/** True when the data on screen is the given person's own, editable copy. */
export function isOwnDataOf(status: Pick<SyncStatus, 'scope' | 'readOnly'>, personId: string): boolean {
  if (!SYNC_ENABLED) return true; // standalone, no accounts: a single person
  return status.scope === personId && !status.readOnly;
}

export interface SwitchDeps {
  client: Pick<SyncClient, 'flush' | 'getStatus'>;
  storage: Pick<Storage, 'setItem' | 'removeItem'>;
  reload: () => void;
}

/**
 * Opens `personId`'s data (null = my own). My unsaved changes are sent first: the other
 * person's document replaces them in this browser's storage, so switching away with
 * changes still unsaved would lose them. Returns false (and stays) when they could not
 * be saved.
 */
export async function switchView(
  personId: string | null,
  deps: SwitchDeps = { client: fitnessSync, storage: sessionStorage, reload: () => window.location.reload() },
): Promise<boolean> {
  const { client, storage, reload } = deps;
  const status = client.getStatus();
  if (!status.readOnly) {
    await client.flush();
    if (client.getStatus().state !== 'synced') return false;
  }
  if (!personId || personId === status.me?.id) storage.removeItem(VIEW_KEY);
  else storage.setItem(VIEW_KEY, personId);
  reload();
  return true;
}
