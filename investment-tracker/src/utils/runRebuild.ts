import { useTransactionStore } from '../store/transactionStore';
import { useAssetStore } from '../store/assetStore';
import { useWalletStore } from '../store/walletStore';
import { useSnapshotStore } from '../store/snapshotStore';
import { useRebuildStatus } from '../store/rebuildStatusStore';
import { rebuildHistory } from './rebuildHistory';
import { rebuildFullHistory, FULL_REBUILD_DAYS } from './rebuildFullHistory';
import { getTodayISO } from './dateUtils';
import { sharedHistoryRebuilt } from '../selectors/rebuildSnapshots';
import type { Snapshot } from '../types';
import { t } from '../i18n';

const BACKUP_KEY = 'investment-snapshots-backup-before-full-rebuild-v2';
const DONE_KEY = 'migration:fullRebuild:v2';

export const fullRebuildDone = (): boolean => {
  try { return localStorage.getItem(DONE_KEY) === '1'; } catch { return true; }
};

/**
 * Has the full rebuild already run — in this browser (flag) or on the shared, synced history
 * (`sharedHistoryRebuilt`)? In the latter case this browser's flag is set too, so it never
 * replays the year over what another device or person already has.
 */
export const fullRebuildAlreadyDone = (snapshots: Snapshot[], today = getTodayISO()): boolean => {
  if (fullRebuildDone()) return true;
  if (!sharedHistoryRebuilt(snapshots, today, FULL_REBUILD_DAYS)) return false;
  try { localStorage.setItem(DONE_KEY, '1'); } catch { /* checked again next load */ }
  return true;
};

/**
 * Replaces the last ~6 months of snapshots (measured AND estimated) with a
 * replay of the transaction log at real daily prices. The rows it overwrites
 * are copied to localStorage once first, so the old numbers can be recovered.
 */
let fullRebuildStartedAt = 0;
const STALE_RUN_MS = 15 * 60_000;

export async function runFullRebuild(): Promise<void> {
  const status = useRebuildStatus.getState();
  // A run flagged as running for longer than any healthy one takes is hung
  // (or was orphaned by a hot reload) — don't let it block a fresh attempt.
  if (status.running && Date.now() - fullRebuildStartedAt < STALE_RUN_MS) return;
  fullRebuildStartedAt = Date.now();
  status.set({ running: true, progress: null, error: null });
  console.warn('[HistoryRebuild] full start');
  try {
    const today = getTodayISO();
    const snapshots = useSnapshotStore.getState().snapshots;
    const report = await rebuildFullHistory(
      useTransactionStore.getState().transactions,
      useAssetStore.getState().assets,
      useWalletStore.getState().wallets,
      snapshots,
      today,
      (progress) => useRebuildStatus.getState().set({ progress })
    );
    if (report.rows.length === 0) throw new Error('nothing to rebuild');
    try {
      if (localStorage.getItem(BACKUP_KEY) === null) {
        const touched = new Set(report.rows.map((r) => r.date));
        localStorage.setItem(BACKUP_KEY, JSON.stringify(snapshots.filter((s) => touched.has(s.date))));
      }
    } catch { /* backup is best-effort */ }
    // Clear the whole window first: days with no rebuilt rows must not keep stale measured ones.
    const first = report.from;
    useSnapshotStore.setState({
      snapshots: useSnapshotStore.getState().snapshots.filter((s) => s.date < first || s.date >= today),
    });
    useSnapshotStore.getState().replaceSnapshotsForDates(report.rows);
    useRebuildStatus.getState().set({ lastReport: report });
    try { localStorage.setItem(DONE_KEY, '1'); } catch { /* retried next load */ }
    const sample = [...new Set(report.rows.map((r) => r.date))].filter((_, i) => i % 30 === 0);
    const byDay = (d: string) => Object.fromEntries(report.rows.filter((r) => r.date === d).map((r) => [r.assetClass, Math.round(r.totalValueUSD)]));
    console.warn(
      `[HistoryRebuild] full done: ${report.days} days (${report.from} → ${report.to}), ${report.rows.length} rows, ` +
        `priced: ${report.priced.join(',')}; at cost: ${report.atCost?.join(',') || 'none'}; ` +
        `vs recorded today: ${JSON.stringify(report.reconcile)}; samples: ${JSON.stringify(Object.fromEntries(sample.map((d) => [d, byDay(d)])))}`
    );
    void FULL_REBUILD_DAYS;
  } catch (e) {
    const message = e instanceof Error ? e.message : t('b-misc2.rebuild');
    useRebuildStatus.getState().set({ error: message });
    console.warn(`[HistoryRebuild] full failed: ${message}`, e);
  } finally {
    useRebuildStatus.getState().set({ running: false, progress: null });
  }
}

/**
 * Runs one rebuild against the current store contents and writes the result.
 * Shared by the automatic run and the Settings button; a second call while one
 * is in flight is ignored rather than racing it.
 */
export async function runRebuild(force = false): Promise<void> {
  const status = useRebuildStatus.getState();
  if (status.running) return;
  status.set({ running: true, progress: null, error: null });
  // console.warn, not console.log, on purpose: Vite forwards browser warnings
  // to the dev-server log, which is the only way to see how a rebuild went in
  // a browser nobody is sitting at — the hub's background iframe included.
  // One line per run, so it is a report, not noise.
  console.warn(`[HistoryRebuild] start (force=${force})`);
  try {
    const report = await rebuildHistory(
      useTransactionStore.getState().transactions,
      useAssetStore.getState().assets,
      useWalletStore.getState().wallets,
      // Read at call time, not captured earlier: the Dashboard may have
      // recorded today's snapshot while this was waiting to start.
      useSnapshotStore.getState().snapshots,
      (progress) => useRebuildStatus.getState().set({ progress }),
      force
    );
    if (report.rows.length > 0) useSnapshotStore.getState().replaceSnapshotsForDates(report.rows);
    useRebuildStatus.getState().set({ lastReport: report });
    console.warn(
      `[HistoryRebuild] done: ${report.days} days (${report.from} → ${report.to}), ${report.rows.length} rows, ` +
        `${report.priced.length} priced symbols; market-priced: ${Object.keys(report.calibration.offset).join(',') || 'none'}; ` +
        `flows-only: ${Object.keys(report.calibration.carried).join(',') || 'none'}`
    );
  } catch (e) {
    const message = e instanceof Error ? e.message : t('b-misc2.rebuild');
    useRebuildStatus.getState().set({ error: message });
    console.warn(`[HistoryRebuild] failed: ${message}`, e);
  } finally {
    useRebuildStatus.getState().set({ running: false, progress: null });
  }
}
