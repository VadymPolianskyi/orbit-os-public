import { describe, it, expect } from 'vitest';
import {
  walletCurrency, isCashInHandWallet, walletCashAsset, defaultPricingCurrency, pricingMode, showCurrencyPicker, dividendCashAsset, perUsd,
} from './formCurrency';
import type { AssetDef, Transaction, Wallet } from '../../types';

const asset = (id: string, symbol: string, assetClass: AssetDef['assetClass']): AssetDef => ({ id, symbol, assetClass });
let n = 0;
const tx = (walletId: string, a: AssetDef, currency: Transaction['currency'] = 'USD'): Transaction => ({
  id: `t${n++}`, date: '2026-01-01', transactionType: 'Deposit', assetClass: a.assetClass, walletId, assetId: a.id, amount: 1, rate: 1, currency,
});

const brlStock = asset('brl-stock', 'BRL', 'Stock');
const brlCash = asset('brl-cash', 'BRL', 'Cash');
const brlDebt = asset('brl-debt', 'BRL', 'Debt');
const usdStock = asset('usd-stock', 'USD', 'Stock');
const usdCash = asset('usd-cash', 'USD', 'Cash');
const eurCash = asset('eur-cash', 'EUR', 'Cash');
const azza = asset('azza3', 'AZZA3', 'Stock');
const voo = asset('voo', 'VOO', 'Stock');
const eth = asset('eth', 'ETH', 'Crypto');
const usdt = asset('usdt', 'USDT', 'Crypto');
const gold = asset('gold', 'Gold', 'Metals');
const assets = [brlCash, brlDebt, brlStock, usdStock, usdCash, eurCash, azza, voo, eth, usdt, gold];

const xp: Wallet = { id: 'xp', name: 'XP' };
const ibkr: Wallet = { id: 'ibkr', name: 'IBKR' };
const mp: Wallet = { id: 'mp', name: 'Mercado Pago' };
const binance: Wallet = { id: 'binance', name: 'Binance' };
const wise: Wallet = { id: 'wise', name: 'Wise', defaultCurrency: 'USD' };
const split: Wallet = { id: 'split', name: 'Split' };

// XP's history is mostly stored as "USD" (the old form's default) — only the cash asset tells.
const txns: Transaction[] = [
  tx('xp', brlStock), tx('xp', brlStock), tx('xp', azza), tx('xp', brlStock, 'BRL'),
  tx('ibkr', usdStock), tx('ibkr', voo),
  tx('mp', brlCash, 'BRL'),
  tx('binance', usdt), tx('binance', eth),
  tx('wise', brlCash), tx('wise', brlCash),
  tx('split', brlCash), tx('split', eurCash),
];

describe('walletCurrency', () => {
  it('infers BRL for a B3 broker whose rows are stored as USD', () => {
    expect(walletCurrency(xp, txns, assets)).toEqual({ currency: 'BRL', source: 'inferred' });
  });
  it('infers USD for IBKR and BRL for a bank', () => {
    expect(walletCurrency(ibkr, txns, assets)?.currency).toBe('USD');
    expect(walletCurrency(mp, txns, assets)?.currency).toBe('BRL');
  });
  it('an explicit setting wins over history', () => {
    expect(walletCurrency(wise, txns, assets)).toEqual({ currency: 'USD', source: 'explicit' });
  });
  it('a crypto wallet has none (USDT is not a fiat currency)', () => {
    expect(walletCurrency(binance, txns, assets)).toBeUndefined();
  });
  it('no clear majority, no default', () => {
    expect(walletCurrency(split, txns, assets)).toBeUndefined();
    expect(walletCurrency({ id: 'empty', name: 'Empty' }, txns, assets)).toBeUndefined();
    expect(walletCurrency(undefined, txns, assets)).toBeUndefined();
  });
});

describe('cash in hand', () => {
  it('is the wallet named "Cash", whatever the case or spacing', () => {
    expect(isCashInHandWallet({ name: 'Cash' })).toBe(true);
    expect(isCashInHandWallet({ name: ' cash ' })).toBe(true);
    expect(isCashInHandWallet({ name: 'Cash account' })).toBe(false);
    expect(isCashInHandWallet(undefined)).toBe(false);
  });
  it('has no currency of its own, even when most of its rows are BRL', () => {
    const cash: Wallet = { id: 'cash', name: 'Cash' };
    const rows = [tx('cash', brlCash, 'BRL'), tx('cash', brlCash, 'BRL'), tx('cash', usdCash)];
    expect(walletCurrency(cash, rows, assets)).toBeUndefined();
    expect(walletCurrency({ ...cash, defaultCurrency: 'EUR' }, rows, assets)?.currency).toBe('EUR');
  });
});

describe('walletCashAsset', () => {
  it("picks the BRL this wallet actually uses (XP's Stock-class sweep, not the bank's)", () => {
    expect(walletCashAsset(assets, txns, 'xp', 'BRL')).toBe(brlStock);
    expect(walletCashAsset(assets, txns, 'mp', 'BRL')).toBe(brlCash);
  });
  it('narrows by class when given', () => {
    expect(walletCashAsset(assets, txns, 'nowhere', 'BRL', 'Debt')).toBe(brlDebt);
  });
  it('stays undefined when nothing decides between candidates', () => {
    expect(walletCashAsset(assets, txns, 'nowhere', 'BRL')).toBeUndefined();
    expect(walletCashAsset(assets, txns, 'xp', undefined)).toBeUndefined();
  });
});

describe('defaultPricingCurrency', () => {
  it('a fiat cash asset is priced in itself, whatever the wallet', () => {
    expect(defaultPricingCurrency(brlCash, undefined)).toBe('BRL');
    expect(defaultPricingCurrency(eurCash, 'BRL')).toBe('EUR');
  });
  it('a B3 stock in XP is priced in BRL; an IBKR one in USD', () => {
    expect(defaultPricingCurrency(azza, 'BRL')).toBe('BRL');
    expect(defaultPricingCurrency(voo, 'USD')).toBe('USD');
  });
  it('coins and stablecoins stay in USD, even in a BRL wallet', () => {
    expect(defaultPricingCurrency(eth, 'BRL')).toBe('USD');
    expect(defaultPricingCurrency(usdt, undefined)).toBe('USD');
  });
  it('falls back to USD', () => {
    expect(defaultPricingCurrency(gold, undefined)).toBe('USD');
    expect(defaultPricingCurrency(undefined, undefined)).toBe('USD');
  });
});

describe('pricingMode / showCurrencyPicker', () => {
  it('classifies each case', () => {
    expect(pricingMode(usdCash, 'USD')).toBe('usd-locked');
    expect(pricingMode(usdt, 'USD')).toBe('usd-locked');
    expect(pricingMode(brlCash, 'BRL')).toBe('self-fx');
    expect(pricingMode(azza, 'BRL')).toBe('price-fx');
    expect(pricingMode(eth, 'USD')).toBe('price-usd');
  });
  it('hides the select where there is nothing to choose, keeps it for legacy rows', () => {
    expect(showCurrencyPicker(brlCash, 'BRL')).toBe(false);
    expect(showCurrencyPicker(usdCash, 'USD')).toBe(false);
    expect(showCurrencyPicker(azza, 'BRL')).toBe(true);
    expect(showCurrencyPicker(eth, 'USD')).toBe(true);
    // BRL stored as priced in USD (old form): editable so it can be fixed
    expect(pricingMode(brlCash, 'USD')).toBe('price-usd');
    expect(showCurrencyPicker(brlCash, 'USD')).toBe(true);
  });
});

describe('dividendCashAsset', () => {
  it("lands an XP dividend in XP's BRL of the payer's class", () => {
    expect(dividendCashAsset(assets, txns, 'xp', azza, 'BRL')).toBe(brlStock);
  });
  it('an IBKR dividend lands in USD', () => {
    expect(dividendCashAsset(assets, txns, 'ibkr', voo, 'USD')).toBe(usdStock);
  });
  it('no wallet currency, no guess', () => {
    expect(dividendCashAsset(assets, txns, 'binance', eth, undefined)).toBeUndefined();
  });
});

describe('perUsd', () => {
  it('turns USD per unit into units per USD', () => {
    expect(perUsd(0.2)).toBeCloseTo(5);
    expect(perUsd(0)).toBe(0);
  });
});
