import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { AssetClass, Snapshot } from '../types';
import { nanoid } from './nanoid';

/** When the set was written: the `Date.now()` that starts a nanoid, or -1 (imported, rebuilt). */
function writtenAt(s: Snapshot): number {
  const n = Number(s.id.split('-')[0]);
  return Number.isFinite(n) ? n : -1;
}

/**
 * Keeps **one set of rows per day**: a day holds at most one row per asset class.
 *
 * The store itself never writes a second set (recordDailySnapshot replaces the day), but
 * sync does: two browsers each record the same day under their own random ids, and the
 * three-way merge (lists merged by `id`) keeps both sets. `valueOverTime` sums every row
 * for a date, so the day showed twice the portfolio (16/12/2026: $37.8k for a $18.9k
 * portfolio). A day with a repeated class keeps only one writer's set: a recorded set over
 * an estimated (rebuilt) one, then the most recently written. Days without a repeat are
 * returned untouched, in their original order.
 */
export function oneSetPerDay(snapshots: Snapshot[]): Snapshot[] {
  const byDate = new Map<string, Snapshot[]>();
  for (const s of snapshots) {
    const rows = byDate.get(s.date);
    if (rows) rows.push(s);
    else byDate.set(s.date, [s]);
  }
  const keep = new Map<string, string>(); // date → set key to keep
  const setKey = (s: Snapshot) => `${s.estimated ? 'e' : 'r'}:${writtenAt(s)}:${s.id.split('-')[0]}`;
  for (const [date, rows] of byDate) {
    const classes = new Set(rows.map((r) => r.assetClass));
    if (classes.size === rows.length) continue;
    let best: Snapshot | null = null;
    for (const r of rows) {
      if (
        !best ||
        (!!best.estimated && !r.estimated) ||
        (!!best.estimated === !!r.estimated && writtenAt(r) >= writtenAt(best))
      ) best = r;
    }
    keep.set(date, setKey(best!));
  }
  if (keep.size === 0) return snapshots;
  const seen = new Set<string>();
  return snapshots.filter((s) => {
    const k = keep.get(s.date);
    if (k === undefined) return true;
    if (setKey(s) !== k) return false;
    const dc = `${s.date}|${s.assetClass}`; // same writer twice: still one row per class
    if (seen.has(dc)) return false;
    seen.add(dc);
    return true;
  });
}

interface SnapshotState {
  snapshots: Snapshot[];
  importSnapshots: (items: Snapshot[]) => void;
  recordDailySnapshot: (date: string, totalsByClass: Partial<Record<AssetClass, number>>) => void;
  replaceSnapshotsForDates: (rows: Snapshot[]) => void;
}

export const useSnapshotStore = create<SnapshotState>()(
  persist(
    (set, get) => ({
      snapshots: [],
      importSnapshots: (items) => {
        set({ snapshots: oneSetPerDay([...get().snapshots, ...items]) });
      },

      /**
       * Writes today's mark: one row per asset class, **replacing** whatever
       * was already stored for `date`.
       *
       * Replace rather than append because this runs every time the Dashboard
       * mounts — appending would stack a dozen rows on the same day and
       * `valueOverTime`, which sums every row for a date, would report a
       * portfolio a dozen times too large. Re-running it later the same day is
       * meant to refine that day's figure, not add to it.
       *
       * Classes worth $0 are dropped: the imported history only ever carried
       * rows for classes that existed that day, and writing zeroes would make
       * `stackedValueOverTime` draw a band for a class that isn't held.
       */
      recordDailySnapshot: (date, totalsByClass) => {
        const rows: Snapshot[] = Object.entries(totalsByClass)
          .filter(([, value]) => typeof value === 'number' && Number.isFinite(value) && Math.abs(value) > 0.01)
          .map(([assetClass, value]) => ({
            id: nanoid(),
            date,
            assetClass: assetClass as AssetClass,
            totalValueUSD: value as number,
          }));
        if (rows.length === 0) return;
        set({ snapshots: [...get().snapshots.filter((s) => s.date !== date), ...rows] });
      },

      /**
       * Bulk version of the above, for the history rebuild: swaps in every
       * supplied row and clears whatever those same dates already held.
       *
       * Replace, not append, for the same reason — `valueOverTime` sums every
       * row for a date, so re-running a rebuild would otherwise double each
       * rebuilt day. Dates NOT present in `rows` are untouched, so a rebuild
       * of one gap never disturbs recorded history elsewhere.
       */
      replaceSnapshotsForDates: (rows) => {
        if (rows.length === 0) return;
        const touched = new Set(rows.map((r) => r.date));
        set({ snapshots: [...get().snapshots.filter((s) => !touched.has(s.date)), ...rows] });
      },
    }),
    {
      name: 'investment-snapshots',
      // v1: first explicit version — same shape as the unversioned (v0) blobs,
      // so migrate is identity. Bump + transform here on any future shape change.
      version: 1,
      migrate: (persisted) => persisted as SnapshotState,
      // Runs on every rehydrate, which is how a synced (merged) document reaches the store.
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<SnapshotState>;
        return { ...current, ...p, snapshots: oneSetPerDay(p.snapshots ?? current.snapshots) };
      },
    }
  )
);
