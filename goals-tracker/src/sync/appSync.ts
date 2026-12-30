// Goals's sync setup: one document PER PERSON, fully separate (nobody sees the other's
// roadmap or habits; the server refuses it too). See src/sync/syncClient.ts and root
// CLAUDE.md § Accounts and sync.
import { createSyncClient, type Doc } from './syncClient';
import { HABIT_STORE_VERSION } from '../store/habitStoreVersion';
import { isParked } from '../shell/parked';

/** Every persisted store of this app. Attached files are on the server too, apart from the document (utils/attachmentStorage.ts); nav state stays on the device. */
export const GOALS_SYNC_KEYS = ['goals-roadmap', 'goals-habits', 'goals-hobbies'];

/**
 * A person's very first document. The habit store's built-in default is the owner's
 * legacy habit history (data/legacyHabitsSeed.ts), which must never appear as someone
 * else's: a new document starts with no habits instead.
 */
export const GOALS_EMPTY_DOC: Doc = {
  'goals-habits': { state: { habits: [], logs: {} }, version: HABIT_STORE_VERSION },
};

/** Off only when VITE_SYNC=off (the app then runs from browser storage alone, as before). */
export const SYNC_ENABLED = import.meta.env.VITE_SYNC !== 'off';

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

export const goalsSync = createSyncClient({
  app: 'goals',
  isParked,
  kind: 'person',
  keys: GOALS_SYNC_KEYS,
  emptyDoc: GOALS_EMPTY_DOC,
  allowAdopt: false, // data is on the server; never upload a browser copy again (see syncClient.ts)
  devUser: devUserOverride(),
});
