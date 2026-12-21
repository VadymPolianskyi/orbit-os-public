import { describe, it, expect } from 'vitest';
import { heldFirstSymbols } from './priceFetchOrder';
import type { AssetDef, Transaction } from '../types';

const asset = (id: string, symbol: string): Pick<AssetDef, 'id' | 'symbol'> => ({ id, symbol });

let seq = 0;
function txn(assetId: string, transactionType: Transaction['transactionType'], amount: number): Transaction {
  return {
    id: `t${seq++}`,
    date: '2026-01-01',
    transactionType,
    assetClass: 'Stock',
    walletId: 'w1',
    assetId,
    amount,
    rate: 1,
    currency: 'USD',
  };
}

describe('heldFirstSymbols', () => {
  it('puts currently-held symbols before closed ones', () => {
    const assets = [asset('a', 'ZZZZ3'), asset('b', 'AAAA3')];
    const transactions = [
      txn('a', 'Buy', 10), // still held
      txn('b', 'Buy', 5),
      txn('b', 'Sell', 5), // closed out
    ];
    expect(heldFirstSymbols(assets, transactions)).toEqual(['ZZZZ3', 'AAAA3']);
  });

  it('sorts alphabetically inside each group, so the order is stable across renders', () => {
    const assets = [asset('a', 'CPTS11'), asset('b', 'BBAS3'), asset('c', 'ZED3'), asset('d', 'ALPHA3')];
    const transactions = [txn('a', 'Buy', 1), txn('b', 'Buy', 1)];
    expect(heldFirstSymbols(assets, transactions)).toEqual(['BBAS3', 'CPTS11', 'ALPHA3', 'ZED3']);
  });

  it('treats float dust left by a closed position as not held', () => {
    const assets = [asset('a', 'DUST3'), asset('b', 'REAL3')];
    const transactions = [
      txn('a', 'Buy', 3),
      txn('a', 'Sell', 2.999999999999),
      txn('b', 'Buy', 1),
    ];
    expect(heldFirstSymbols(assets, transactions)).toEqual(['REAL3', 'DUST3']);
  });

  it('counts a symbol as held when any asset row carrying it is held', () => {
    const assets = [asset('a', 'BRL'), asset('b', 'BRL'), asset('c', 'OTHER3')];
    const transactions = [txn('b', 'Deposit', 100)];
    expect(heldFirstSymbols(assets, transactions)[0]).toBe('BRL');
  });

  it('lists every symbol exactly once, even with no transactions at all', () => {
    const assets = [asset('a', 'ONE3'), asset('b', 'TWO3')];
    expect(heldFirstSymbols(assets, [])).toEqual(['ONE3', 'TWO3']);
  });
});
