import { snapshotStores, subscribeAllStores } from './backup';
import { buildExportPayload } from '../utils/exportImport';
import { postBackup, type BackupOutcome } from '../utils/backupClient';
import { recordOutcome } from '../utils/backupStatus';

// Keeps a copy of everything on disk, outside the browser (server/backupStore.ts).
// The browser's own storage is the single point of failure this exists to remove:
// a store emptied by a code revert once took a month of entries with it, and
// nothing anywhere else held a copy.

/** Quiet period after the last change before saving — a burst of edits is one backup. */
export const DEBOUNCE_MS = 15_000;
/** First save after the app opens. */
export const STARTUP_DELAY_MS = 3_000;
/** Re-confirm (and re-detect a missing endpoint) even when nothing changes. */
export const HEARTBEAT_MS = 5 * 60_000;

/** The data, serialized without the export timestamp, for change detection. */
function signature(): { payload: ReturnType<typeof buildExportPayload>; sig: string } {
  const payload = buildExportPayload(snapshotStores());
  return { payload, sig: JSON.stringify({ ...payload, exportedAt: undefined }) };
}

let lastSentSig: string | null = null;

/**
 * Saves the current data now. `force` also sends data identical to the last
 * successful send — used before a restore/import, where "the server already has
 * it" has to be re-confirmed rather than assumed.
 */
export async function backupNow(opts: { force?: boolean; keepalive?: boolean } = {}): Promise<BackupOutcome> {
  const { payload, sig } = signature();
  if (payload.entries.length === 0 && payload.monthConfigs.length === 0) {
    // Nothing worth protecting, and an empty state must never be what we call a backup.
    return { ok: true, saved: false, reason: 'empty' };
  }
  if (!opts.force && sig === lastSentSig) return { ok: true, saved: false, reason: 'unchanged' };
  const outcome = await postBackup(payload, fetch, opts.keepalive);
  if (outcome.ok) lastSentSig = sig;
  recordOutcome(outcome);
  return outcome;
}

/** Starts watching every store; returns the stop function. */
export function startAutoBackup(): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const schedule = () => {
    clearTimeout(timer);
    timer = setTimeout(() => void backupNow(), DEBOUNCE_MS);
  };

  const unsubscribe = subscribeAllStores(schedule);
  const startup = setTimeout(() => void backupNow({ force: true }), STARTUP_DELAY_MS);
  const heartbeat = setInterval(() => void backupNow({ force: true }), HEARTBEAT_MS);

  // Leaving the page is the moment unsaved changes would otherwise be lost.
  const flush = () => {
    clearTimeout(timer);
    void backupNow({ keepalive: true });
  };
  const onVisibility = () => {
    if (document.visibilityState === 'hidden') flush();
  };
  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('pagehide', flush);

  return () => {
    clearTimeout(timer);
    clearTimeout(startup);
    clearInterval(heartbeat);
    unsubscribe();
    document.removeEventListener('visibilitychange', onVisibility);
    window.removeEventListener('pagehide', flush);
  };
}
