import { describe, it, expect } from 'vitest';
import { transactionCost } from './transactionCost';
import type { Transaction } from '../types';

const tx = (p: Partial<Transaction>): Transaction => ({
  id: 't', date: '2026-03-10', transactionType: 'Deposit', assetClass: 'Stock', walletId: 'w', assetId: 'a', amount: 1, rate: 1, currency: 'USD', ...p,
});

describe('transactionCost', () => {
  it('a land instalment shows the reais paid and that day’s BRL/USD rate', () => {
    // R$500 of a R$95,000 plot, booked when 1 USD = 5.12 BRL
    const t = tx({ assetClass: 'Land', amount: 500 / 95_000, rate: 95_000 / 5.12, currency: 'BRL' });
    const c = transactionCost(t, [], 'MG-Caetanopolis')!;
    expect(c.currency).toBe('BRL');
    expect(c.totalCost).toBeCloseTo(500);
    expect(c.costPerUnit).toBe(95_000);
    expect(c.fxPerUsd).toBeCloseTo(5.12);
    expect(c.usdTotal).toBeCloseTo(500 / 5.12);
  });

  it('older land rows stored as "USD" still come out in reais', () => {
    const t = tx({ assetClass: 'Land', amount: 500 / 95_000, rate: 16_245, currency: 'USD' });
    expect(transactionCost(t, [], 'MG')!.totalCost).toBeCloseTo(500);
  });

  it('a gold deposit shows its USD price per unit and total', () => {
    const c = transactionCost(tx({ assetClass: 'Metals', amount: 10, rate: 87.232 }), [], 'Gold')!;
    expect(c).toMatchObject({ currency: 'USD', costPerUnit: 87.232 });
    expect(c.totalCost).toBeCloseTo(872.32);
  });

  it('a Buy with a cash leg uses the leg’s native amount and commission', () => {
    const buy = tx({ id: 'b', transactionType: 'Buy', amount: 10, rate: 8, currency: 'BRL', linkGroupId: 'g' });
    const leg = tx({ id: 'c', transactionType: 'Sell', amount: 455, rate: 0.18, currency: 'BRL', note: 'Auto: funds buy of X', linkGroupId: 'g' });
    const fee = tx({ id: 'f', transactionType: 'Comission', amount: 5, rate: 0.18, currency: 'BRL', note: 'Auto: commission for buy of X', linkGroupId: 'g' });
    expect(transactionCost(buy, [leg, fee], 'AZZA3')).toEqual({ totalCost: 455, costPerUnit: 45.5, commission: 5, grossCash: 460, currency: 'BRL' });
  });

  it('a Buy without a cash leg falls back to USD instead of showing nothing', () => {
    const c = transactionCost(tx({ transactionType: 'Buy', amount: 2, rate: 3, currency: 'BRL' }), [], 'VALE3')!;
    expect(c).toMatchObject({ currency: 'USD', totalCost: 6, costPerUnit: 3 });
  });

  it('cash-asset deposits and unpriced rows stay empty', () => {
    expect(transactionCost(tx({ rate: 0.19, amount: 500, currency: 'BRL' }), [], 'BRL')).toBeNull();
    expect(transactionCost(tx({ transactionType: 'Staking Reward', assetClass: 'Crypto', rate: 0 }), [], 'ATOM')).toBeNull();
  });
});
