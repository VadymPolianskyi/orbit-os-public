import { describe, it, expect } from 'vitest';
import { isBrazilian, segmentNeeds, segmentOf } from './segmentReturnsFeed';
import type { AssetDef, Transaction } from '../types';

const asset = (id: string, symbol: string, assetClass: AssetDef['assetClass'] = 'Stock'): AssetDef => ({ id, symbol, assetClass });
let n = 0;
const tx = (assetId: string, date: string, type: Transaction['transactionType'], amount: number, rate: number): Transaction => ({
  id: `t${n++}`, date, transactionType: type, assetClass: 'Stock', walletId: 'w', assetId, amount, rate, currency: 'USD',
});

describe('segmentOf', () => {
  it('Tesouro Direto and Brazilian funds are B3-side, not US stocks', () => {
    expect(segmentOf(asset('a', 'Tesouro SELIC'))).toBe('brStocks');
    expect(segmentOf(asset('a', 'TESOURO IPCA 2050'))).toBe('brStocks');
    expect(segmentOf(asset('a', 'Kinea Atlas'))).toBe('brStocks');
    expect(segmentOf(asset('a', 'B5P211'))).toBe('brStocks');
    expect(segmentOf(asset('a', 'HEI.A'))).toBe('usStocks');
    expect(segmentOf(asset('a', 'VWRA'))).toBe('usStocks');
    expect(isBrazilian('KO')).toBe(false);
  });
});

describe('segmentNeeds', () => {
  const today = '2026-12-16';
  it('a closed position needs prices only up to its last trade; an open one up to today', () => {
    const assets = [asset('t', 'Tesouro SELIC'), asset('k', 'KYIV')];
    const txs = [
      tx('t', '2024-12-09', 'Buy', 0.04, 2579), tx('t', '2026-03-16', 'Sell', 0.04, 3486),
      tx('k', '2025-01-01', 'Buy', 1, 12),
    ];
    const needs = segmentNeeds(txs, assets, today);
    const t = needs.find((x) => x.asset.id === 't')!;
    expect([t.from, t.to, t.heldNow]).toEqual(['2024-12-09', '2026-03-16', false]);
    expect(t.trades).toEqual([{ date: '2024-12-09', price: 2579 }, { date: '2026-03-16', price: 3486 }]);
    expect(needs.find((x) => x.asset.id === 'k')!.to).toBe(today);
  });
  it('leaves out positions closed before the window opens, and unpriced rows as anchors', () => {
    const assets = [asset('o', 'IRBO'), asset('a', 'ALIGN', 'Crypto')];
    const txs = [
      tx('o', '2022-01-01', 'Buy', 5, 30), tx('o', '2022-06-01', 'Sell', 5, 31),
      { ...tx('a', '2024-12-17', 'Buy', 100, 0), assetClass: 'Crypto' as const },
    ];
    const needs = segmentNeeds(txs, assets, today);
    expect(needs.map((x) => x.asset.symbol)).toEqual(['ALIGN']);
    expect(needs[0].trades).toEqual([]);
  });
});
