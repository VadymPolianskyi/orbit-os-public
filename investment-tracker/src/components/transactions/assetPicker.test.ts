import { describe, it, expect } from 'vitest';
import { assetPickerGroups } from './assetPicker';
import type { AssetDef, Transaction } from '../../types';

const asset = (id: string, symbol: string, assetClass: AssetDef['assetClass'] = 'Crypto'): AssetDef => ({ id, symbol, assetClass });
const tx = (walletId: string, assetId: string): Transaction => ({
  id: `${walletId}-${assetId}`, date: '2026-01-01', transactionType: 'Buy', assetClass: 'Crypto', walletId, assetId, amount: 1, rate: 1, currency: 'USD',
});
const assets = [asset('usdt', 'USDT'), asset('eth', 'ETH'), asset('btc', 'BTC'), asset('new', 'SOL'), asset('brl', 'BRL', 'Cash'), asset('aapl', 'AAPL', 'Stock')];
const txns = [tx('binance', 'usdt'), tx('trust', 'eth'), tx('trust', 'btc')];

describe('assetPickerGroups', () => {
  it('offers a coin held only in another wallet, after the wallet’s own (ETH on Binance)', () => {
    const g = assetPickerGroups(assets, txns, 'binance', { assetClass: 'Crypto' });
    expect(g.wallet.map((a) => a.symbol)).toEqual(['USDT', 'SOL']);
    expect(g.other.map((a) => a.symbol)).toEqual(['BTC', 'ETH']);
  });

  it('keeps the class filter and never offers crypto to a fiat-only wallet', () => {
    const g = assetPickerGroups(assets, txns, 'bank', { fiatOnlyWallet: true });
    expect([...g.wallet, ...g.other].some((a) => a.assetClass === 'Crypto')).toBe(false);
    expect(g.wallet.map((a) => a.symbol)).toEqual(['BRL', 'AAPL']);
  });

  it('puts everything in one group before a wallet is chosen', () => {
    const g = assetPickerGroups(assets, txns, '', { assetClass: 'Crypto' });
    expect(g.other).toEqual([]);
    expect(g.wallet).toHaveLength(4);
  });
});
