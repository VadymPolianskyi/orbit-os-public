// Finança's sync setup: ONE shared document for the whole household.
// See src/sync/syncClient.ts for how syncing works and root CLAUDE.md § Accounts and sync.
import { createSyncClient, type Doc } from './syncClient';
import { markEntriesAddedBy } from '../utils/addedBy';
import type { MonthlyEntry } from '../types';
import { isParked } from '../shell/parked';

/** Every persisted store of this app (CLAUDE.md § Zustand stores). */
export const FINANCE_SYNC_KEYS = [
  'finance-entries',
  'finance-categories',
  'finance-templates',
  'finance-savings',
  'finance-installments',
  'finance-credit-cards',
  'finance-debts',
  'finance-investment-savings',
  'finance-suggestions',
  'finance-shopping',
  'finance-vehicles',
  'finance-caixinhas',
  'finance-projects',
  'finance-foreign-wallets',
];

/** Off only when VITE_SYNC=off (the app then runs from browser storage alone, as before). */
export const SYNC_ENABLED = import.meta.env.VITE_SYNC !== 'off';

/** Dev only: `localStorage['orbit-dev-user'] = 'joyce'` makes this tab act as Joyce. */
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

/** Data adopted from the owner's browser: every spending in it was added by them. */
export function prepareFinanceAdopt(doc: Doc, ownerId: string): Doc {
  const raw = doc['finance-entries'] as { state?: { entries?: MonthlyEntry[] } } | undefined;
  if (!raw?.state?.entries) return doc;
  return {
    ...doc,
    'finance-entries': { ...raw, state: { ...raw.state, entries: markEntriesAddedBy(raw.state.entries, ownerId) } } as never,
  };
}

export const financeSync = createSyncClient({
  app: 'finance',
  isParked,
  kind: 'shared',
  keys: FINANCE_SYNC_KEYS,
  allowAdopt: false, // data is on the server; never upload a browser copy again (see syncClient.ts)
  prepareAdopt: (doc, me) => prepareFinanceAdopt(doc, me.id),
  devUser: devUserOverride(),
});
