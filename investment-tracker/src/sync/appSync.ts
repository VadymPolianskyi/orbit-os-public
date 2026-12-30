// Investments' sync setup: ONE shared document for the whole household (both people see
// and edit the same portfolio). See src/sync/syncClient.ts and root CLAUDE.md § Accounts and sync.
import { createSyncClient } from './syncClient'
import { isParked } from '../shell/parked'

/**
 * The persisted stores' localStorage keys. `investment-live-valuation` is left out on
 * purpose: it is a price cache, rebuilt on each device.
 */
export const INVESTMENT_SYNC_KEYS = [
  'investment-transactions',
  'investment-assets',
  'investment-wallets',
  'investment-income',
  'investment-snapshots',
  'investment-staking',
  'investment-sync-settings',
  'investment-class-colors',
  'investment-dashboard-config',
  'investment-wallet-plan-inputs',
  'investment-plan-overrides',
]

/** Off only when VITE_SYNC=off (the app then runs from browser storage alone, as before). */
export const SYNC_ENABLED = import.meta.env.VITE_SYNC !== 'off'

/** Dev only: `?as=joyce` (remembered in localStorage) makes this tab act as Joyce. */
export function devUserOverride(): string | null {
  if (!import.meta.env.DEV || typeof window === 'undefined') return null
  try {
    const fromUrl = new URLSearchParams(window.location.search).get('as')
    if (fromUrl) localStorage.setItem('orbit-dev-user', fromUrl)
    return localStorage.getItem('orbit-dev-user')
  } catch {
    return null
  }
}

export const investmentSync = createSyncClient({
  app: 'investment',
  isParked,
  kind: 'shared',
  keys: INVESTMENT_SYNC_KEYS,
  allowAdopt: false, // data is on the server; never upload a browser copy again (see syncClient.ts)
  devUser: devUserOverride(),
})
