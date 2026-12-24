import type { AssetDef, Transaction } from '../types';

/** What a transaction row shows in its Asset column. */
export interface TransactionAsset {
  assetId: string;
  symbol: string;
  /** Dividend only: the cash the payment landed in, e.g. "BRL". */
  paidIn?: string;
  /** Dividend only: the row does not say which asset paid it (or that asset was deleted). */
  payerMissing?: boolean;
}

/**
 * A dividend row is stored on the cash it landed in, with the payer in
 * `sourceAssetId`. The payer is what a reader wants to see, so it takes the
 * Asset column and the cash becomes a detail under it.
 */
export function transactionAsset(t: Transaction, assets: AssetDef[]): TransactionAsset {
  const own = { assetId: t.assetId, symbol: assets.find((a) => a.id === t.assetId)?.symbol ?? '—' };
  if (t.transactionType !== 'Dividend') return own;
  const payer = t.sourceAssetId ? assets.find((a) => a.id === t.sourceAssetId) : undefined;
  if (!payer) return { ...own, payerMissing: true };
  return { assetId: payer.id, symbol: payer.symbol, paidIn: own.symbol };
}
