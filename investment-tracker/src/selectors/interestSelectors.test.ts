import { describe, it, expect } from 'vitest';
import { interestByWallet, monthlyInterest } from './interestSelectors';
import type { Transaction } from '../types';

let seq = 0;
function txn(
  date: string,
  walletId: string,
  amount: number,
  rate = 1,
  transactionType: Transaction['transactionType'] = 'Interest'
): Transaction {
  return {
    id: `t${seq++}`,
    date,
    transactionType,
    assetClass: 'Cash',
    walletId,
    assetId: 'brl',
    amount,
    rate,
    currency: 'BRL',
  };
}

const name = (id: string) => ({ mp: 'Mercado Pago', wise: 'Wise' })[id] ?? id;

describe('interestByWallet', () => {
  it('accumulates per wallet in USD, largest first', () => {
    const rows = interestByWallet(
      [txn('2026-01-05', 'mp', 10, 0.2), txn('2026-02-05', 'mp', 15, 0.2), txn('2026-01-09', 'wise', 2, 1)],
      name
    );
    expect(rows.map((r) => [r.wallet, Number(r.totalUSD.toFixed(2))])).toEqual([
      ['Mercado Pago', 5],
      ['Wise', 2],
    ]);
  });

  it('reports the payment count and the first/last dates', () => {
    const rows = interestByWallet([txn('2026-03-01', 'mp', 1), txn('2026-01-01', 'mp', 1), txn('2026-02-01', 'mp', 1)], name);
    expect(rows[0]).toMatchObject({ count: 3, firstDate: '2026-01-01', lastDate: '2026-03-01' });
  });

  it('counts Staking Reward as interest but never Dividend', () => {
    const rows = interestByWallet(
      [txn('2026-01-01', 'mp', 10, 1, 'Staking Reward'), txn('2026-01-01', 'mp', 99, 1, 'Dividend'), txn('2026-01-01', 'mp', 5, 1, 'Deposit')],
      name
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].totalUSD).toBe(10);
  });

  it('omits wallets that have never been credited rather than showing a zero', () => {
    expect(interestByWallet([txn('2026-01-01', 'mp', 0.5)], name).map((r) => r.walletId)).toEqual(['mp']);
  });
});

describe('with dividends (class pages)', () => {
  const rows = [txn('2026-07-20', 'xp', 10), txn('2026-09-11', 'xp', 5, 1, 'Dividend'), txn('2026-10-07', 'xp', 2, 1, 'Dividend')];

  it('adds Dividend rows to the monthly series when asked', () => {
    expect(monthlyInterest(rows, '2026-10-15', true).map((p) => [p.month, p.total])).toEqual([
      ['2026-07', 10],
      ['2026-08', 0],
      ['2026-09', 5],
      ['2026-10', 2],
    ]);
    expect(monthlyInterest(rows, undefined).map((p) => p.month)).toEqual(['2026-07']);
  });

  it('counts them in the per-wallet summary only when asked', () => {
    expect(interestByWallet(rows, name)[0]).toMatchObject({ count: 1, totalUSD: 10 });
    expect(interestByWallet(rows, name, true)[0]).toMatchObject({ count: 3, totalUSD: 17, lastDate: '2026-10-07' });
  });
});

describe('monthlyInterest', () => {
  it('splits each month by wallet and keeps a running total', () => {
    const points = monthlyInterest([
      txn('2026-01-05', 'mp', 10),
      txn('2026-01-20', 'wise', 5),
      txn('2026-02-05', 'mp', 20),
    ]);
    expect(points).toEqual([
      { month: '2026-01', total: 15, cumulative: 15, byWallet: { mp: 10, wise: 5 } },
      { month: '2026-02', total: 20, cumulative: 35, byWallet: { mp: 20 } },
    ]);
  });

  it('fills a month that paid nothing, so the gap is visible in the trend', () => {
    const points = monthlyInterest([txn('2026-01-05', 'mp', 10), txn('2026-03-05', 'mp', 10)]);
    expect(points.map((p) => [p.month, p.total, p.cumulative])).toEqual([
      ['2026-01', 10, 10],
      ['2026-02', 0, 10],
      ['2026-03', 10, 20],
    ]);
  });

  it('fills across a year boundary', () => {
    const points = monthlyInterest([txn('2025-11-05', 'mp', 1), txn('2026-02-05', 'mp', 1)]);
    expect(points.map((p) => p.month)).toEqual(['2025-11', '2025-12', '2026-01', '2026-02']);
  });

  it('stops at the last credit when no end date is given', () => {
    const points = monthlyInterest([txn('2026-01-05', 'mp', 10)]);
    expect(points).toHaveLength(1);
  });

  it('runs on to the end date\'s month with zeros, keeping the total flat', () => {
    const points = monthlyInterest([txn('2026-07-20', 'xp', 10)], '2026-10-15');
    expect(points.map((p) => [p.month, p.total, p.cumulative])).toEqual([
      ['2026-07', 10, 10],
      ['2026-08', 0, 10],
      ['2026-09', 0, 10],
      ['2026-10', 0, 10],
    ]);
  });

  it('ignores an end date that is not after the last credit', () => {
    expect(monthlyInterest([txn('2026-03-05', 'mp', 10)], '2026-01-31')).toHaveLength(1);
  });

  it('is empty for a portfolio that earns no interest', () => {
    expect(monthlyInterest([txn('2026-01-01', 'mp', 10, 1, 'Deposit')])).toEqual([]);
  });
});
