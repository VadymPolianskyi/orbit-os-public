import { useEffect } from 'react';
import { useSnapshotStore } from '../../store/snapshotStore';
import { daysNeedingRebuild } from '../../selectors/rebuildSnapshots';
import { runRebuild, runFullRebuild, fullRebuildAlreadyDone } from '../../utils/runRebuild';

// Once per page load is plenty: a run that fills the gap leaves nothing for
// the next check to find, and one that fails will be retried on the next load.
let attempted = false;

/**
 * Fills a gap in the snapshot history automatically, without anyone having to
 * find a button for it. Mounted at app level (next to ParentBridge) so it runs
 * whichever page is open — including inside the hub, where this app's iframe
 * stays mounted in the background.
 *
 * Only acts when a gap day has no current-version rebuilt row, so it costs
 * nothing once history is complete, and re-runs by itself when
 * `REBUILD_VERSION` moves to a better method.
 */
export function HistoryRebuilder() {
  const snapshots = useSnapshotStore((s) => s.snapshots);
  const needed = daysNeedingRebuild(snapshots) !== null;

  useEffect(() => {
    if (attempted) return;
    // One-time full rebuild of the last ~6 months from the transaction log;
    // it supersedes the gap-only rebuild, which carried classes flat.
    // The flag is per browser, the snapshots are shared: a history someone already rebuilt
    // counts as done (see sharedHistoryRebuilt), or this browser would overwrite it.
    if (!fullRebuildAlreadyDone(useSnapshotStore.getState().snapshots)) {
      attempted = true;
      void runFullRebuild();
      return;
    }
    if (!needed) return;
    attempted = true;
    void runRebuild();
  }, [needed]);

  return null;
}
