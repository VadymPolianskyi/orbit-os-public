import type { Transaction } from '../types';
import { getTodayISO } from '../utils/dateUtils';

export interface StakingRewardStats {
  count: number;
  /** Coins received as rewards, all time. */
  totalQuantity: number;
  /** USD value of those rewards, each valued at its own rate on the day received. */
  totalUSD: number;
  firstDate?: string;
  lastDate?: string;
  /** Coins received in the last 30 days. */
  last30dQuantity: number;
  /** Mean reward size, in coins. */
  avgQuantity: number;
  /**
   * Rough annualised reward rate: rewards received, as a fraction of the amount
   * currently staked, extrapolated over the observed window.
   *
   * Undefined when nothing is staked or the window is under a week — a couple of
   * days of rewards annualises into a meaningless number. Treat it as an
   * estimate regardless: it assumes the staked amount has been constant for the
   * whole window, and only the *current* amount is recorded.
   */
  impliedApr?: number;
  /** Days the rate above was measured over. */
  windowDays?: number;
}

export function isStakingReward(t: Transaction): boolean {
  return t.transactionType === 'Staking Reward';
}

function daysBetween(fromISO: string, toISO: string): number {
  const ms = Date.parse(`${toISO}T00:00:00Z`) - Date.parse(`${fromISO}T00:00:00Z`);
  return Math.round(ms / 86_400_000);
}

/**
 * Reward history for one asset. Reads only 'Staking Reward' transactions, so an
 * asset whose rewards were logged as plain 'Interest' reports zero until those
 * are converted (see the convertCryptoInterestToStakingRewards migration).
 */
export function stakingRewardStats(
  transactions: Transaction[],
  assetId: string,
  stakedAmount = 0,
  todayISO: string = getTodayISO(),
): StakingRewardStats {
  const rewards = transactions
    .filter((t) => t.assetId === assetId && isStakingReward(t))
    .sort((a, b) => a.date.localeCompare(b.date));

  if (rewards.length === 0) {
    return { count: 0, totalQuantity: 0, totalUSD: 0, last30dQuantity: 0, avgQuantity: 0 };
  }

  const totalQuantity = rewards.reduce((s, t) => s + t.amount, 0);
  const totalUSD = rewards.reduce((s, t) => s + t.amount * t.rate, 0);
  const firstDate = rewards[0].date;
  const lastDate = rewards[rewards.length - 1].date;

  const cutoff = new Date(Date.parse(`${todayISO}T00:00:00Z`) - 30 * 86_400_000)
    .toISOString()
    .slice(0, 10);
  const last30dQuantity = rewards
    .filter((t) => t.date > cutoff)
    .reduce((s, t) => s + t.amount, 0);

  // Measure from the first reward to today rather than to the last reward:
  // rewards that have stopped arriving should drag the rate down, not be
  // flattered by ignoring the silence since.
  const windowDays = Math.max(daysBetween(firstDate, todayISO), 1);
  const impliedApr =
    stakedAmount > 0 && windowDays >= 7
      ? (totalQuantity / stakedAmount) * (365 / windowDays)
      : undefined;

  return {
    count: rewards.length,
    totalQuantity,
    totalUSD,
    firstDate,
    lastDate,
    last30dQuantity,
    avgQuantity: totalQuantity / rewards.length,
    impliedApr,
    windowDays,
  };
}
