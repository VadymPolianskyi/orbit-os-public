import { describe, it, expect } from 'vitest';
import { assetPickerSections } from './assetPicker';
import type { AssetDef, Transaction } from '../../types';

const asset = (id: string, symbol: string, assetClass: AssetDef['assetClass'] = 'Stock'): AssetDef => ({ id, symbol, assetClass });
let n = 0;
const tx = (walletId: string, assetId: string, transactionType: Transaction['transactionType'] = 'Buy', amount = 1): Transaction => ({
  id: `t${n++}`, date: '2026-01-01', transactionType, assetClass: 'Stock', walletId, assetId, amount, rate: 1, currency: 'BRL',
});

const hglg = asset('hglg', 'HGLG11');
const xpml = asset('xpml', 'XPML11');
const vale = asset('vale', 'VALE3');
const azza = asset('azza', 'AZZA3');
const brl = asset('brl', 'BRL');
const fresh = asset('fresh', 'PRIO3');
const voo = asset('voo', 'VOO');
const assets = [vale, hglg, azza, brl, xpml, fresh, voo];
const txns = [
  tx('xp', hglg.id), tx('xp', vale.id),
  tx('xp', xpml.id, 'Buy', 2), tx('xp', xpml.id, 'Sell', 2), // sold out
  tx('xp', azza.id, 'Buy', 0.3), tx('xp', azza.id, 'Sell', 0.1), tx('xp', azza.id, 'Sell', 0.2), // float crumb
  tx('xp', brl.id, 'Deposit', 500),
  tx('ibkr', voo.id),
];

describe('assetPickerSections', () => {
  const sections = assetPickerSections(assets, txns, 'xp', 'XP');

  it('lists what the wallet holds now first, FIIs before Stocks, cash last of them', () => {
    expect(sections.map((s) => s.label)).toEqual([
      'In XP now · FIIs (real estate funds)',
      'In XP now · Stocks',
      'In XP now · Cash',
      'Held in XP before',
      'Not used yet',
      'Other assets',
    ]);
    expect(sections[0].assets.map((a) => a.symbol)).toEqual(['HGLG11']);
    expect(sections[1].assets.map((a) => a.symbol)).toEqual(['VALE3']);
  });

  it('a sold-out position (even with a float crumb) moves to "held before"', () => {
    expect(sections.find((s) => s.kind === 'past')!.assets.map((a) => a.symbol)).toEqual(['AZZA3', 'XPML11']);
  });

  it('never-used and other wallets’ assets come last', () => {
    expect(sections.find((s) => s.kind === 'unused')!.assets.map((a) => a.symbol)).toEqual(['PRIO3']);
    expect(sections.find((s) => s.kind === 'other')!.assets.map((a) => a.symbol)).toEqual(['VOO']);
  });

  it('every asset appears exactly once', () => {
    const ids = sections.flatMap((s) => s.assets.map((a) => a.id));
    expect(ids.sort()).toEqual(assets.map((a) => a.id).sort());
  });
});
