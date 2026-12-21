import { describe, it, expect, beforeEach } from 'vitest';
import { useSnapshotStore } from './snapshotStore';
import { valueOverTime, stackedValueOverTime } from '../selectors/portfolioSelectors';

beforeEach(() => {
  useSnapshotStore.setState({ snapshots: [] });
});

const read = () => useSnapshotStore.getState().snapshots;
const record = useSnapshotStore.getState().recordDailySnapshot;

describe('recordDailySnapshot', () => {
  it('writes one row per asset class for the day', () => {
    record('2026-10-02', { Stock: 1000, Crypto: 500, Debt: 2500 });
    expect(read().map((s) => [s.assetClass, s.totalValueUSD]).sort()).toEqual([
      ['Crypto', 500],
      ['Debt', 2500],
      ['Stock', 1000],
    ]);
    expect(read().every((s) => s.date === '2026-10-02' && s.id)).toBe(true);
  });

  it('replaces the same day instead of stacking rows on every Dashboard mount', () => {
    record('2026-10-02', { Stock: 1000 });
    record('2026-10-02', { Stock: 1100 });
    record('2026-10-02', { Stock: 1200 });

    // Appending would make valueOverTime — which sums every row for a date —
    // report a portfolio three times too large.
    expect(read()).toHaveLength(1);
    expect(valueOverTime(read())).toEqual([{ date: '2026-10-02', total: 1200 }]);
  });

  it('leaves other days untouched', () => {
    record('2026-10-01', { Stock: 900 });
    record('2026-10-02', { Stock: 1000 });
    record('2026-10-02', { Stock: 1050 });

    expect(valueOverTime(read())).toEqual([
      { date: '2026-10-01', total: 900 },
      { date: '2026-10-02', total: 1050 },
    ]);
  });

  it('drops classes worth nothing rather than drawing an empty band', () => {
    record('2026-10-02', { Stock: 1000, Metals: 0, Land: undefined });
    const stacked = stackedValueOverTime(read());
    expect(Object.keys(stacked[0])).toEqual(['date', 'Stock']);
  });

  it('ignores a non-finite total instead of persisting NaN into the history', () => {
    record('2026-10-02', { Stock: Number.NaN, Crypto: 500 });
    expect(read().map((s) => s.assetClass)).toEqual(['Crypto']);
  });

  it('writes nothing at all when there is nothing to record', () => {
    record('2026-10-02', {});
    expect(read()).toEqual([]);
  });

  it('still appends imported history without disturbing recorded days', () => {
    record('2026-10-02', { Stock: 1000 });
    useSnapshotStore.getState().importSnapshots([
      { id: 'i1', date: '2026-01-01', assetClass: 'Stock', totalValueUSD: 10 },
    ]);
    expect(read()).toHaveLength(2);
  });
});

describe('replaceSnapshotsForDates', () => {
  const replace = () => useSnapshotStore.getState().replaceSnapshotsForDates;

  it('swaps in the rebuilt rows and clears what those dates held', () => {
    useSnapshotStore.setState({
      snapshots: [{ id: 'old', date: '2026-08-10', assetClass: 'Stock', totalValueUSD: 1 }],
    });

    replace()([
      { id: 'r1', date: '2026-08-10', assetClass: 'Stock', totalValueUSD: 100, estimated: true },
      { id: 'r2', date: '2026-08-11', assetClass: 'Stock', totalValueUSD: 110, estimated: true },
    ]);

    expect(valueOverTime(useSnapshotStore.getState().snapshots)).toEqual([
      { date: '2026-08-10', total: 100 },
      { date: '2026-08-11', total: 110 },
    ]);
  });

  it('leaves dates it was not given alone', () => {
    useSnapshotStore.setState({
      snapshots: [{ id: 'keep', date: '2026-07-28', assetClass: 'Stock', totalValueUSD: 500 }],
    });
    replace()([{ id: 'r1', date: '2026-08-10', assetClass: 'Stock', totalValueUSD: 100, estimated: true }]);
    expect(useSnapshotStore.getState().snapshots.find((s) => s.id === 'keep')).toBeDefined();
  });

  it('re-running a rebuild does not double the days', () => {
    const rows = [{ id: 'r1', date: '2026-08-10', assetClass: 'Stock' as const, totalValueUSD: 100, estimated: true }];
    replace()(rows);
    replace()(rows);
    expect(useSnapshotStore.getState().snapshots).toHaveLength(1);
  });
});
