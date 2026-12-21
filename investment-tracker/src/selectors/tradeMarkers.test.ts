import { describe, it, expect } from 'vitest';
import { tradeMarkers } from './tradeMarkers';
import type { AssetDef, Transaction } from '../types';

const assets: AssetDef[] = [
  { id: 'a', symbol: 'PRIO3', assetClass: 'Stock' },
  { id: 'c', symbol: 'BRL', assetClass: 'Stock' },
];
const seg = (a: AssetDef) => (a.symbol === 'PRIO3' ? 'br' : null);
let n = 0;
const tx = (date: string, type: Transaction['transactionType'], assetId: string, amount: number, rate: number): Transaction =>
  ({ id: `t${n++}`, date, transactionType: type, assetClass: 'Stock', walletId: 'w', assetId, amount, rate, currency: 'BRL' });

describe('tradeMarkers', () => {
  it('one marker per segment and day, coloured by net direction, ignoring cash legs', () => {
    const out = tradeMarkers(
      [tx('2026-03-01', 'Buy', 'a', 10, 5), tx('2026-03-01', 'Sell', 'c', 50, 1), tx('2026-03-01', 'Sell', 'a', 2, 5), tx('2026-04-01', 'Sell', 'a', 5, 6)],
      assets, seg, null
    );
    expect(out.map((m) => [m.date, m.side, m.trades.length])).toEqual([['2026-03-01', 'buy', 2], ['2026-04-01', 'sell', 1]]);
  });
  it('respects the window start and skips non-trades', () => {
    const out = tradeMarkers([tx('2026-01-01', 'Buy', 'a', 1, 1), tx('2026-05-01', 'Dividend', 'a', 1, 1)], assets, seg, '2026-02-01');
    expect(out).toEqual([]);
  });
});
