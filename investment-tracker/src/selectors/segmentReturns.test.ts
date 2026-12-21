import { describe, it, expect } from 'vitest';
import { segmentIndex, unpricedSymbols } from './segmentReturns';
import type { AssetDef, Transaction } from '../types';

const assets: AssetDef[] = [{ id: 'a', symbol: 'AAA', assetClass: 'Crypto' }];
let n = 0;
const tx = (date: string, type: Transaction['transactionType'], amount: number): Transaction =>
  ({ id: `t${n++}`, date, transactionType: type, assetClass: 'Crypto', walletId: 'w', assetId: 'a', amount, rate: 1, currency: 'USD' });
const prices = { AAA: { '2026-01-01': 10, '2026-01-02': 10, '2026-01-03': 20, '2026-01-04': 20, '2026-01-05': 10 } };
const seg = new Set(['AAA']);

describe('segmentIndex', () => {
  it('tracks price moves of what was held', () => {
    const out = segmentIndex([tx('2026-01-01', 'Buy', 1)], assets, seg, prices, '2026-01-02', '2026-01-05');
    expect(out.map((p) => Math.round(p.value))).toEqual([100, 200, 200, 100]);
  });
  it('a later deposit is not a gain, and holding size does not matter', () => {
    const a = segmentIndex([tx('2026-01-01', 'Buy', 1)], assets, seg, prices, '2026-01-02', '2026-01-05');
    const b = segmentIndex([tx('2026-01-01', 'Buy', 1), tx('2026-01-03', 'Buy', 100)], assets, seg, prices, '2026-01-02', '2026-01-05');
    expect(b[0].value).toBeCloseTo(a[0].value); // before the deposit: identical
    expect(b[1].value).toBeCloseTo(200); // the day of the deposit still uses the old quantity
    expect(b[3].value).toBeCloseTo(100); // 20 → 10 is -50% whatever was bought
  });
  it('skips days where nothing can be priced', () => {
    expect(segmentIndex([], assets, seg, prices, '2026-01-02', '2026-01-05')).toEqual([]);
  });

  it('dividends paid in the segment currency count as return (total return)', () => {
    const cashAsset: AssetDef = { id: 'c', symbol: 'USD', assetClass: 'Cash' };
    const div: Transaction = { id: 'd', date: '2026-01-04', transactionType: 'Dividend', assetClass: 'Cash', walletId: 'w', assetId: 'c', amount: 2, rate: 1, currency: 'USD', sourceAssetId: 'a' };
    const base = segmentIndex([tx('2026-01-01', 'Buy', 1)], [...assets, cashAsset], seg, prices, '2026-01-02', '2026-01-05', 'USD');
    const withDiv = segmentIndex([tx('2026-01-01', 'Buy', 1), div], [...assets, cashAsset], seg, prices, '2026-01-02', '2026-01-05', 'USD');
    expect(withDiv[2].value).toBeGreaterThan(base[2].value); // day of the payout: 20 → 20 plus 2 on 20 = +10%
    expect(withDiv[2].value / withDiv[1].value).toBeCloseTo(1.1);
    // a dividend paid in another currency is not mixed in
    const wrongCcy = segmentIndex([tx('2026-01-01', 'Buy', 1), div], [...assets, cashAsset], seg, prices, '2026-01-02', '2026-01-05', 'BRL');
    expect(wrongCcy[2].value).toBeCloseTo(base[2].value);
  });
  it('lists held members that nothing prices', () => {
    expect(unpricedSymbols([tx('2026-01-01', 'Buy', 1)], assets, seg, {}, '2026-01-01')).toEqual(['AAA']);
    expect(unpricedSymbols([tx('2026-01-01', 'Buy', 1)], assets, seg, prices, '2026-01-01')).toEqual([]);
  });
});
