// i18n-ignore-file — one-off data migrations write stored text, never shown as UI.
import type { AssetDef, Transaction } from '../types';
import { STABLECOINS } from '../hooks/useCryptoPrices';

const FLAG = 'migration:fixStablecoinZeroRates:v1';

/**
 * A USD stablecoin is worth $1, so a stored `rate` of 0 on one is always a gap, never a price: the form used to ask
 * for a rate on a USDC withdrawal, left it blank, and the row was booked at $0.00 — dropping it out of every
 * capital and P&L figure that multiplies amount by rate. Pure: returns the corrected list and how many rows changed.
 */
export function fixStablecoinRates(transactions: Transaction[], assets: AssetDef[]): { transactions: Transaction[]; fixed: number } {
  const stable = new Set(assets.filter((a) => STABLECOINS.has(a.symbol)).map((a) => a.id));
  let fixed = 0;
  const out = transactions.map((t) => {
    if (stable.has(t.assetId) && !(t.rate > 0)) {
      fixed++;
      return { ...t, rate: 1 };
    }
    return t;
  });
  return { transactions: out, fixed };
}

/** Runs once on boot (see main.tsx); edits localStorage directly like the other migrations. */
export function fixStablecoinZeroRates(): void {
  if (localStorage.getItem(FLAG)) return;
  const txRaw = localStorage.getItem('investment-transactions');
  const assetRaw = localStorage.getItem('investment-assets');
  if (!txRaw || !assetRaw) return;
  const txStore = JSON.parse(txRaw);
  const assets: AssetDef[] = JSON.parse(assetRaw).state.assets;
  const { transactions, fixed } = fixStablecoinRates(txStore.state.transactions, assets);
  if (fixed > 0) {
    txStore.state.transactions = transactions;
    localStorage.setItem('investment-transactions', JSON.stringify(txStore));
  }
  localStorage.setItem(FLAG, '1');
  console.log(`[Migration] fixStablecoinZeroRates: set rate 1 on ${fixed} stablecoin row(s)`);
}
