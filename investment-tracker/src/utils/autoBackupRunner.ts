import { saveBackup } from './backupClient';
import { useAutoBackupStatus } from '../store/autoBackupStatusStore';
import { investmentSync, SYNC_ENABLED } from '../sync/appSync';
import type { SyncState } from '../sync/syncClient';
import { t } from '../i18n';

/**
 * Whether the data-loss guard applies to an automatic backup. It exists for a fresh browser
 * that re-seeded old history from the bundled spreadsheet; with sync on, that never happens.
 * When the browser shows exactly the server's shared document ('synced'), a backup is a copy
 * of that document, and a smaller one means the household's data shrank on the server, where
 * the sync server guards it. On 2026-12-16 a restore there left orbitos.live's backups paused
 * for good: the newest file was the broken 2987-transaction state, every copy of the restored
 * 2895 was refused. A browser offline or with unsaved changes stays guarded.
 */
export function guardApplies(syncEnabled: boolean, state: SyncState): boolean {
  return !(syncEnabled && state === 'synced');
}

/**
 * One automatic backup attempt, reporting its outcome to the status store.
 * Returns whether the data is now safely on disk.
 */
export async function runAutoBackup(force = false): Promise<boolean> {
  const status = useAutoBackupStatus.getState();
  try {
    const skipGuard = force || !guardApplies(SYNC_ENABLED, investmentSync.getStatus().state);
    const result = await saveBackup('auto', skipGuard);
    if (result.status === 'shrunk') {
      status.set({ shrunk: { previous: result.previous, current: result.current }, error: null });
      console.warn(`[Backup] paused: ${result.current} transactions vs ${result.previous} in the newest backup`);
      return false;
    }
    status.set({ lastOkAt: new Date().toISOString(), error: null, shrunk: null });
    if (result.status === 'saved') console.warn(`[Backup] saved ${result.backup.name}`);
    return true;
  } catch (err) {
    const message = err instanceof Error ? err.message : t('b-misc2.backupFailed');
    status.set({ error: message });
    console.warn(`[Backup] failed: ${message}`);
    return false;
  }
}
