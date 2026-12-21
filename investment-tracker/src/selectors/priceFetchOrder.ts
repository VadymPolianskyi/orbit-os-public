import type { AssetDef, Transaction } from '../types';
import { signedQuantity } from './portfolioSelectors';

/**
 * Below this a "holding" is float dust left over from a fully-closed
 * position, not something owned — same reasoning as `assetHoldings`'s own
 * value filter, one step earlier in the pipeline.
 */
const HELD_EPSILON = 1e-8;

/**
 * The order to ask a price feed for symbols in: everything currently held
 * first, then everything else.
 *
 * Feeds are batched and rate-limited, so the tail of a long symbol list is
 * the part most likely to arrive late or not at all — and a portfolio
 * accumulates far more closed positions than open ones. Putting held symbols
 * first means a partial success is a useful one: the rows showing a quantity
 * get their price, and the ones that were sold years ago are what goes
 * without.
 *
 * Both groups are sorted alphabetically inside themselves, and the quantity
 * this reads comes from transactions only — never from a live price. An
 * order derived from live prices would feed back into the fetch key that
 * produced it and re-fetch forever.
 */
export function heldFirstSymbols(assets: Pick<AssetDef, 'id' | 'symbol'>[], transactions: Transaction[]): string[] {
  const quantityByAsset = new Map<string, number>();
  for (const t of transactions) {
    quantityByAsset.set(t.assetId, (quantityByAsset.get(t.assetId) ?? 0) + signedQuantity(t));
  }

  // A symbol counts as held if ANY asset row carrying it is held — the same
  // symbol can exist as more than one AssetDef (see TransactionForm's note on
  // per-class currency assets).
  const held = new Set<string>();
  const all = new Set<string>();
  for (const asset of assets) {
    all.add(asset.symbol);
    if ((quantityByAsset.get(asset.id) ?? 0) > HELD_EPSILON) held.add(asset.symbol);
  }

  const byName = (a: string, b: string) => a.localeCompare(b);
  return [
    ...[...held].sort(byName),
    ...[...all].filter((s) => !held.has(s)).sort(byName),
  ];
}
