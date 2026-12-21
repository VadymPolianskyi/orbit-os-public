import type { Transaction } from '../types';

export type PricePointDirection = 'in' | 'out' | 'neutral';

export interface AssetPricePoint {
  id: string;
  date: string;
  rate: number; // USD price per unit at the time of this transaction
  amount: number;
  transactionType: Transaction['transactionType'];
  direction: PricePointDirection;
}

// Buy/Deposit are acquisition events (green — "I bought this"), Sell/Withdraw
// are disposal events (red — "I sold this"), matching the same INCREASES/
// DECREASES split the rest of the app already uses for cost-basis math.
// Interest, Comission, and Rebalance stay neutral — they're not a buy or sell.
function directionFor(type: Transaction['transactionType']): PricePointDirection {
  if (type === 'Buy' || type === 'Deposit') return 'in';
  if (type === 'Sell' || type === 'Withdraw') return 'out';
  return 'neutral';
}

// A price-over-time line built from the asset's own transaction history — this
// app has no historical market-price feed for arbitrary assets, so this plots
// what the user actually paid/received at each transaction instead.
export function assetPriceTimeline(transactions: Transaction[], assetId: string): AssetPricePoint[] {
  return transactions
    .filter((t) => t.assetId === assetId)
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((t) => ({
      id: t.id,
      date: t.date,
      rate: t.rate,
      amount: t.amount,
      transactionType: t.transactionType,
      direction: directionFor(t.transactionType),
    }));
}
