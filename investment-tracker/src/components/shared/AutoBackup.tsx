import { useEffect } from 'react';
import { useTransactionStore } from '../../store/transactionStore';
import { useAssetStore } from '../../store/assetStore';
import { useWalletStore } from '../../store/walletStore';
import { useIncomeStore } from '../../store/incomeStore';
import { useSnapshotStore } from '../../store/snapshotStore';
import { useStakingStore } from '../../store/stakingStore';
import { useSyncSettingsStore } from '../../store/syncSettingsStore';
import { useAutoBackupStatus } from '../../store/autoBackupStatusStore';
import { runAutoBackup, guardApplies } from '../../utils/autoBackupRunner';
import { investmentSync, SYNC_ENABLED } from '../../sync/appSync';

/** Wait this long after load so the boot migrations have settled before the first copy. */
const FIRST_RUN_DELAY_MS = 20_000;
/** How often to look for unsaved changes. */
const CHECK_EVERY_MS = 60_000;
/** Changes are batched: at most one automatic backup per this long. */
const MIN_GAP_MS = 10 * 60_000;
/** Leaving the tab flushes pending changes, but not more often than this. */
const FLUSH_GAP_MS = 60_000;

const STORES = [
  useTransactionStore, useAssetStore, useWalletStore, useIncomeStore,
  useSnapshotStore, useStakingStore, useSyncSettingsStore,
];

/**
 * Keeps timestamped copies of all the app's data on disk (via the dev server),
 * so a cleared or corrupted browser profile doesn't take the only copy with it.
 *
 * Writes once shortly after load, then whenever something changed and at least
 * ten minutes have passed, and when the tab is hidden. The server skips a copy
 * identical to the newest one, so an idle app writes nothing. Mounted at app
 * level, so it also runs for the hub's always-mounted background iframe.
 */
export function AutoBackup() {
  useEffect(() => {
    let dirty = true; // the first run backs up whatever was loaded
    let lastAttempt = 0;
    let running = false;

    const attempt = async (minGap: number) => {
      if (running || !dirty || Date.now() - lastAttempt < minGap) return;
      // Paused by the data-loss guard: only the user's "Back up anyway" resumes it.
      // A synced browser never pauses (see guardApplies): it backs up the server's document.
      if (useAutoBackupStatus.getState().shrunk && guardApplies(SYNC_ENABLED, investmentSync.getStatus().state)) return;
      running = true;
      lastAttempt = Date.now();
      dirty = false;
      const ok = await runAutoBackup();
      if (!ok) dirty = true; // try again next time round
      running = false;
    };

    const unsubscribe = STORES.map((s) => s.subscribe(() => { dirty = true; }));
    const first = setTimeout(() => void attempt(0), FIRST_RUN_DELAY_MS);
    const poll = setInterval(() => void attempt(MIN_GAP_MS), CHECK_EVERY_MS);
    const onHidden = () => { if (document.visibilityState === 'hidden') void attempt(FLUSH_GAP_MS); };
    document.addEventListener('visibilitychange', onHidden);

    return () => {
      unsubscribe.forEach((u) => u());
      clearTimeout(first);
      clearInterval(poll);
      document.removeEventListener('visibilitychange', onHidden);
    };
  }, []);

  return null;
}
