import { describe, it, expect } from 'vitest';
import { stakingRewardStats } from './stakingSelectors';
import type { Transaction, TransactionType } from '../types';

let n = 0;
function t(date: string, transactionType: TransactionType, amount: number, rate: number, assetId = 'sol'): Transaction {
  return { id: `k${n++}`, date, transactionType, assetClass: 'Crypto', walletId: 'w', assetId, amount, rate, currency: 'USD' };
}

describe('stakingRewardStats', () => {
  it('returns zeros when there are no rewards', () => {
    expect(stakingRewardStats([t('2026-01-01', 'Buy', 10, 100)], 'sol', 10, '2026-09-22')).toEqual({
      count: 0, totalQuantity: 0, totalUSD: 0, last30dQuantity: 0, avgQuantity: 0,
    });
  });

  it('sums rewards for the asset only, each valued at its own rate', () => {
    const txns = [
      t('2026-03-10', 'Staking Reward', 0.5, 100),
      t('2026-01-10', 'Staking Reward', 1, 80),
      t('2026-02-10', 'Interest', 3, 90), // not a staking reward
      t('2026-02-10', 'Staking Reward', 9, 1, 'eth'), // other asset
    ];
    const s = stakingRewardStats(txns, 'sol', 0, '2026-09-22');
    expect(s.count).toBe(2);
    expect(s.totalQuantity).toBeCloseTo(1.5, 9);
    expect(s.totalUSD).toBeCloseTo(130, 9);
    expect(s.firstDate).toBe('2026-01-10');
    expect(s.lastDate).toBe('2026-03-10');
    expect(s.avgQuantity).toBeCloseTo(0.75, 9);
    expect(s.impliedApr).toBeUndefined(); // nothing staked
  });

  it('counts only the last 30 days in last30dQuantity (cutoff exclusive)', () => {
    const txns = [
      t('2026-08-23', 'Staking Reward', 1, 1), // exactly 30 days before -> excluded
      t('2026-08-24', 'Staking Reward', 2, 1),
      t('2026-09-22', 'Staking Reward', 4, 1),
    ];
    expect(stakingRewardStats(txns, 'sol', 100, '2026-09-22').last30dQuantity).toBeCloseTo(6, 9);
  });

  it('annualises rewards over first-reward→today against the staked amount', () => {
    // 1 coin of rewards over 73 days on 100 staked -> 1% * 365/73 = 5%
    const s = stakingRewardStats([t('2026-07-11', 'Staking Reward', 1, 1)], 'sol', 100, '2026-09-22');
    expect(s.windowDays).toBe(73);
    expect(s.impliedApr).toBeCloseTo(0.05, 9);
  });

  it('withholds the APR for windows under a week', () => {
    const s = stakingRewardStats([t('2026-09-18', 'Staking Reward', 1, 1)], 'sol', 100, '2026-09-22');
    expect(s.windowDays).toBe(4);
    expect(s.impliedApr).toBeUndefined();
  });
});
