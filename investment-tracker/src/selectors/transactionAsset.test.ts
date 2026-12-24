import { describe, it, expect } from 'vitest';
import { transactionAsset } from './transactionAsset';
import type { AssetDef, Transaction } from '../types';

const assets: AssetDef[] = [
  { id: 'brl', symbol: 'BRL', assetClass: 'Stock' },
  { id: 'fii', symbol: 'XPML11', assetClass: 'Stock' },
];
const txn = (over: Partial<Transaction>): Transaction => ({
  id: 't', date: '2026-12-10', transactionType: 'Dividend', assetClass: 'Stock', walletId: 'w',
  assetId: 'brl', amount: 10, rate: 0.2, currency: 'BRL', ...over,
});

describe('transactionAsset', () => {
  // The Recent transactions table showed every dividend as just "BRL".
  it('shows the asset that paid a dividend, and the cash it landed in', () => {
    expect(transactionAsset(txn({ sourceAssetId: 'fii' }), assets)).toEqual({ assetId: 'fii', symbol: 'XPML11', paidIn: 'BRL' });
  });
  it('says so when a dividend has no payer, or its payer was deleted', () => {
    const missing = { assetId: 'brl', symbol: 'BRL', payerMissing: true };
    expect(transactionAsset(txn({}), assets)).toEqual(missing);
    expect(transactionAsset(txn({ sourceAssetId: 'gone' }), assets)).toEqual(missing);
  });
  it('leaves every other type on its own asset', () => {
    expect(transactionAsset(txn({ transactionType: 'Buy', assetId: 'fii' }), assets)).toEqual({ assetId: 'fii', symbol: 'XPML11' });
    expect(transactionAsset(txn({ transactionType: 'Interest', sourceAssetId: 'fii' }), assets)).toEqual({ assetId: 'brl', symbol: 'BRL' });
  });
});
