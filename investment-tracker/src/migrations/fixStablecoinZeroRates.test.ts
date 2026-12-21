import { describe, it, expect } from 'vitest';
import { fixStablecoinRates } from './fixStablecoinZeroRates';
import type { AssetDef, Transaction } from '../types';

const assets: AssetDef[] = [
  { id: 'usdc', symbol: 'USDC', assetClass: 'Crypto' },
  { id: 'arb', symbol: 'ARB', assetClass: 'Crypto' },
];
const t = (assetId: string, rate: number): Transaction =>
  ({ id: `${assetId}${rate}`, date: '2026-10-12', transactionType: 'Withdraw', assetClass: 'Crypto', walletId: 'w', assetId, amount: 46.9, rate, currency: 'USD' });

describe('fixStablecoinRates', () => {
  it('sets rate 1 on stablecoin rows with no rate, and touches nothing else', () => {
    const { transactions, fixed } = fixStablecoinRates([t('usdc', 0), t('usdc', 0.9995), t('arb', 0)], assets);
    expect(fixed).toBe(1);
    expect(transactions.map((x) => x.rate)).toEqual([1, 0.9995, 0]);
  });
});
