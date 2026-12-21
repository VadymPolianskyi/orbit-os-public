// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { useSnapshotStore, oneSetPerDay } from './snapshotStore';
import { valueOverTime } from '../selectors/portfolioSelectors';
import type { Snapshot } from '../types';

const row = (id: string, date: string, assetClass: Snapshot['assetClass'], v: number, estimated?: boolean): Snapshot =>
  ({ id, date, assetClass, totalValueUSD: v, ...(estimated ? { estimated } : {}) });

// What sync produced on 2026-12-16: two browsers each recorded the day, the merge kept both.
const older = [
  row('1797472353720-a-0', '2026-12-16', 'Crypto', 3547.11),
  row('1797472353720-b-1', '2026-12-16', 'Stock', 2449.42),
  row('1797472353720-c-2', '2026-12-16', 'Cash', 4941.73),
];
const newer = [
  row('1797476293482-d-3', '2026-12-16', 'Crypto', 3597.76),
  row('1797476293482-e-4', '2026-12-16', 'Stock', 2449.42),
  row('1797476293482-f-5', '2026-12-16', 'Cash', 4941.73),
];
const dayBefore = [row('1797383053484-g-6', '2026-12-15', 'Stock', 2464.64), row('1797383053484-h-7', '2026-12-15', 'Cash', 4968.05)];

beforeEach(() => {
  localStorage.clear();
  useSnapshotStore.setState({ snapshots: [] });
});

describe('two sets of rows for one day (sync merge of two browsers)', () => {
  it('a synced document with two sets reaches the store as one set: the chart is not doubled', async () => {
    localStorage.setItem(
      'investment-snapshots',
      JSON.stringify({ state: { snapshots: [...dayBefore, ...older, ...newer] }, version: 1 })
    );
    await useSnapshotStore.persist.rehydrate();

    const snaps = useSnapshotStore.getState().snapshots;
    expect(snaps.filter((s) => s.date === '2026-12-16').map((s) => s.id).sort()).toEqual(newer.map((s) => s.id).sort());
    const day = valueOverTime(snaps).find((p) => p.date === '2026-12-16')!;
    expect(day.total).toBeCloseTo(3597.76 + 2449.42 + 4941.73, 2);
    expect(snaps.filter((s) => s.date === '2026-12-15')).toHaveLength(2);
  });

  it('keeps the most recently written set whatever the order', () => {
    expect(oneSetPerDay([...newer, ...older]).map((s) => s.id)).toEqual(newer.map((s) => s.id));
  });

  it('prefers a recorded set over an estimated (rebuilt) one', () => {
    const rebuilt = [row('rebuilt-v2-2026-12-16-Crypto', '2026-12-16', 'Crypto', 3000, true), row('rebuilt-v2-2026-12-16-Stock', '2026-12-16', 'Stock', 99, true)];
    expect(oneSetPerDay([...older, ...rebuilt]).map((s) => s.id)).toEqual(older.map((s) => s.id));
  });

  it('leaves days with one row per class untouched (same array back)', () => {
    const clean = [...dayBefore, ...newer];
    expect(oneSetPerDay(clean)).toBe(clean);
  });
});
