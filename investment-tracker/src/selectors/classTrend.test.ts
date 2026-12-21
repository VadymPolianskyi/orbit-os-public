import { describe, it, expect } from 'vitest';
import { classTrend, lastMeasuredDate } from './classTrend';
import type { Snapshot, Transaction } from '../types';

const snap = (date: string, assetClass: Snapshot['assetClass'], totalValueUSD: number): Snapshot => ({ id: `${date}-${assetClass}`, date, assetClass, totalValueUSD });
const tx = (date: string, transactionType: Transaction['transactionType'], amount: number): Transaction => ({
  id: date + transactionType, date, transactionType, assetClass: 'Metals', walletId: 'safe', assetId: 'gold', amount, rate: 100, currency: 'USD',
});

// Gold bought 2024-08-07 and withdrawn 2026-01-02. Metals rows stop 2025-10-04,
// other classes keep being recorded daily — the reported chart.
const txns = [tx('2024-08-07', 'Deposit', 10), tx('2026-01-02', 'Withdraw', 10)];
const snapshots = [
  snap('2024-08-01', 'Metals', 0), snap('2024-08-01', 'Crypto', 5),
  snap('2024-09-01', 'Metals', 900), snap('2024-09-01', 'Crypto', 5),
  snap('2025-03-17', 'Metals', 0), snap('2025-03-17', 'Crypto', 5), // a missed measurement while held
  snap('2025-10-04', 'Metals', 1247), snap('2025-10-04', 'Crypto', 5),
  snap('2025-12-01', 'Crypto', 5), // held, no Metals row
  snap('2026-02-01', 'Crypto', 5), // sold, no Metals row
  snap('2026-12-09', 'Crypto', 5),
];

describe('classTrend', () => {
  const series = classTrend(snapshots, 'Metals', txns);

  it('breaks the line while gold was held but not recorded, instead of a straight slope to today', () => {
    expect(series.find((p) => p.date === '2025-12-01')!.total).toBeNull();
  });

  it('is 0 once nothing is held, so the drop shows at the sale and stays flat', () => {
    expect(series.find((p) => p.date === '2026-02-01')!.total).toBe(0);
    expect(series.at(-1)).toEqual({ date: '2026-12-09', total: 0 });
  });

  it('treats a recorded $0 while held as missing, not a crash to zero', () => {
    expect(series.find((p) => p.date === '2025-03-17')!.total).toBeNull();
  });

  it('keeps real values and a real $0 before anything was bought', () => {
    expect(series.find((p) => p.date === '2024-08-01')!.total).toBe(0);
    expect(series.find((p) => p.date === '2024-09-01')!.total).toBe(900);
  });

  it('reaches today, so no stale "live estimate" point is needed', () => {
    expect(lastMeasuredDate(series)).toBe('2026-12-09');
  });

  it('nothing recorded and nothing traded → empty', () => {
    expect(classTrend(snapshots, 'Land', [])).toEqual([]);
  });
});
