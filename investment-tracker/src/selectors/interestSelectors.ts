import type { Transaction } from '../types';

/**
 * What counts as interest here: a credit that arrives on a balance just for
 * holding it. `Dividend` is deliberately excluded — it's paid by a specific
 * security, has its own column in the holdings table and its own page, and
 * lumping it in would make a savings account's yield indistinguishable from a
 * stock payout. `Staking Reward` IS included: it's the crypto spelling of the
 * same thing (see `convertCryptoInterestToStakingRewards`, which split those
 * out of `Interest` in the first place).
 */
export const INTEREST_TYPES: Transaction['transactionType'][] = ['Interest', 'Staking Reward']; // i18n-ignore (stored value)

/**
 * `withDividends` is for the class pages, where the card is the income card:
 * on Stock the same BRL sweep receives both old payouts logged as `Interest`
 * and every newer one logged as `Dividend`, so leaving dividends out made the
 * card look as if the payouts stopped when they had only changed type.
 */
function isInterest(t: Transaction, withDividends: boolean): boolean {
  return INTEREST_TYPES.includes(t.transactionType) || (withDividends && t.transactionType === 'Dividend');
}

export interface WalletInterestSummary {
  walletId: string;
  wallet: string;
  totalUSD: number;
  /** How many credits — a monthly payer and a one-off read very differently. */
  count: number;
  firstDate: string;
  lastDate: string;
}

/**
 * Accumulated interest per wallet, largest first. One row per wallet that has
 * ever been credited, so a wallet that pays nothing simply doesn't appear
 * rather than showing a zero.
 */
export function interestByWallet(
  transactions: Transaction[],
  walletName: (walletId: string) => string,
  withDividends = false
): WalletInterestSummary[] {
  const byWallet = new Map<string, { total: number; count: number; first: string; last: string }>();
  for (const t of transactions) {
    if (!isInterest(t, withDividends)) continue;
    const cur = byWallet.get(t.walletId) ?? { total: 0, count: 0, first: t.date, last: t.date };
    cur.total += t.amount * t.rate;
    cur.count += 1;
    if (t.date < cur.first) cur.first = t.date;
    if (t.date > cur.last) cur.last = t.date;
    byWallet.set(t.walletId, cur);
  }
  return [...byWallet.entries()]
    .map(([walletId, v]) => ({
      walletId,
      wallet: walletName(walletId),
      totalUSD: v.total,
      count: v.count,
      firstDate: v.first,
      lastDate: v.last,
    }))
    .sort((a, b) => b.totalUSD - a.totalUSD);
}

export interface InterestMonthPoint {
  month: string; // YYYY-MM
  /** Every wallet's interest that month. */
  total: number;
  /** Running total of `total` from the first credited month onward. */
  cumulative: number;
  /** Per-wallet amounts, keyed by wallet id so colours can match the tabs. */
  byWallet: Record<string, number>;
}

/**
 * Interest per calendar month, with a running total.
 *
 * Months between the first and last credit are filled in with zero rather
 * than skipped: a savings balance that paid nothing in March is a real gap in
 * the trend, and leaving it out would draw a continuous line that quietly
 * hides it. When `until` (YYYY-MM-DD, normally today) is given, the series also
 * runs on to that date's month with zeros: the axis should reach the present,
 * or a wallet whose last payout was in July looks like its data stops in July
 * instead of like three months that paid nothing.
 */
export function monthlyInterest(transactions: Transaction[], until?: string, withDividends = false): InterestMonthPoint[] {
  const byMonth = new Map<string, Record<string, number>>();
  for (const t of transactions) {
    if (!isInterest(t, withDividends)) continue;
    const month = t.date.substring(0, 7);
    const entry = byMonth.get(month) ?? {};
    entry[t.walletId] = (entry[t.walletId] ?? 0) + t.amount * t.rate;
    byMonth.set(month, entry);
  }
  if (byMonth.size === 0) return [];

  const months = [...byMonth.keys()].sort();
  const end = until && until.substring(0, 7) > months[months.length - 1] ? until.substring(0, 7) : months[months.length - 1];
  const filled: string[] = [];
  for (let m = months[0]; m <= end; m = nextMonth(m)) filled.push(m);

  let running = 0;
  return filled.map((month) => {
    const byWallet = byMonth.get(month) ?? {};
    const total = Object.values(byWallet).reduce((s, v) => s + v, 0);
    running += total;
    return { month, total, cumulative: running, byWallet };
  });
}

function nextMonth(month: string): string {
  const [y, m] = month.split('-').map(Number);
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
}
