import { describe, it, expect } from 'vitest';
import { filterTransactions, transactionValue, sortTransactions, sortByEntryDesc, groupTransactionsByMonth, monthlyVolume, groupLinkedTransactions } from './transactionSelectors';
import type { Transaction, TransactionType, AssetClass } from '../types';

let n = 0;
function t(date: string, transactionType: TransactionType, amount: number, rate: number, extra: Partial<Transaction> = {}): Transaction {
  return { id: `x${n++}`, date, transactionType, assetClass: 'Cash' as AssetClass, walletId: 'w1', assetId: 'a1', amount, rate, currency: 'USD', ...extra };
}

describe('filterTransactions', () => {
  const txns = [
    t('2026-01-01', 'Deposit', 1, 1),
    t('2026-01-02', 'Buy', 1, 1, { assetClass: 'Crypto', walletId: 'w2', assetId: 'btc' }),
    t('2026-01-03', 'Sell', 1, 1, { assetClass: 'Crypto', walletId: 'w2', assetId: 'eth' }),
  ];
  it('returns everything with no filters', () => {
    expect(filterTransactions(txns, {})).toHaveLength(3);
  });
  it('ANDs every filter given', () => {
    expect(filterTransactions(txns, { assetClass: 'Crypto' })).toHaveLength(2);
    expect(filterTransactions(txns, { assetClass: 'Crypto', transactionType: 'Sell' }).map((x) => x.assetId)).toEqual(['eth']);
    expect(filterTransactions(txns, { walletId: 'w2', assetId: 'btc' })).toHaveLength(1);
    expect(filterTransactions(txns, { walletId: 'w1', assetId: 'btc' })).toHaveLength(0);
  });
  it('limits to an inclusive date range', () => {
    expect(filterTransactions(txns, { dateFrom: '2026-01-02' }).map((x) => x.date)).toEqual(['2026-01-02', '2026-01-03']);
    expect(filterTransactions(txns, { dateFrom: '2026-01-02', dateTo: '2026-01-02' })).toHaveLength(1);
  });
  it('matches every query word against the supplied search text, ignoring accents and case', () => {
    const labels: Record<string, string> = { a1: 'USD Wise', btc: 'BTC Binance', eth: 'ETH Binance' };
    const text = (x: Transaction) => `${labels[x.assetId]} ${x.note ?? ''}`;
    expect(filterTransactions(txns, { query: 'binance' }, text)).toHaveLength(2);
    expect(filterTransactions(txns, { query: 'BINANCE btc' }, text).map((x) => x.assetId)).toEqual(['btc']);
    const noted = [t('2026-02-01', 'Deposit', 1, 1, { note: 'Salário setembro' })];
    expect(filterTransactions(noted, { query: 'salario' })).toHaveLength(1);
  });
});

describe('transactionValue / sortTransactions', () => {
  const a = t('2026-01-02', 'Buy', 2, 10); // 20
  const b = t('2026-01-01', 'Buy', 5, 1); // 5
  const c = t('2026-01-03', 'Buy', 1, 100); // 100
  it('values a transaction as amount × rate', () => {
    expect(transactionValue(a)).toBe(20);
  });
  it('sorts by date, amount and value in either direction without mutating', () => {
    const input = [a, b, c];
    expect(sortTransactions(input, 'date', 'asc')).toEqual([b, a, c]);
    expect(sortTransactions(input, 'amount', 'desc')).toEqual([b, a, c]);
    expect(sortTransactions(input, 'value', 'asc')).toEqual([b, a, c]);
    expect(sortTransactions(input, 'value', 'desc')).toEqual([c, a, b]);
    expect(input).toEqual([a, b, c]);
  });
});

describe('groupTransactionsByMonth', () => {
  it('chunks consecutive same-month runs', () => {
    const txns = [t('2026-03-02', 'Buy', 1, 1), t('2026-03-01', 'Buy', 1, 1), t('2026-02-28', 'Buy', 1, 1)];
    expect(groupTransactionsByMonth(txns).map((g) => [g.month, g.transactions.length])).toEqual([['2026-03', 2], ['2026-02', 1]]);
    expect(groupTransactionsByMonth([])).toEqual([]);
  });
});

describe('monthlyVolume', () => {
  it('counts only Deposit (in) and Withdraw (out), by month', () => {
    const txns = [
      t('2026-02-01', 'Deposit', 100, 1),
      t('2026-01-15', 'Deposit', 50, 2),
      t('2026-01-20', 'Withdraw', 30, 1),
      t('2026-01-21', 'Sell', 999, 1),
      t('2026-01-22', 'Buy', 999, 1),
    ];
    expect(monthlyVolume(txns)).toEqual([
      { month: '2026-01', inflow: 100, outflow: 30 },
      { month: '2026-02', inflow: 100, outflow: 0 },
    ]);
  });
});

describe('sortByEntryDesc', () => {
  const t = (id: string, date: string): Transaction => ({
    id,
    date,
    transactionType: 'Buy',
    assetClass: 'Stock',
    walletId: 'xp',
    assetId: 'a',
    amount: 1,
    rate: 1,
    currency: 'BRL',
  });

  it('puts the most recently entered first within one day', () => {
    // Entered in this order on the same afternoon: deposit, then PRIO3, then
    // VILG11. The list reads newest-day-first, so the day must read that way too.
    const entered = [t('deposit', '2026-10-02'), t('prio3', '2026-10-02'), t('vilg11', '2026-10-02')];
    expect(sortByEntryDesc(entered).map((x) => x.id)).toEqual(['vilg11', 'prio3', 'deposit']);
  });

  it('still orders days newest first, with entry order only breaking ties', () => {
    const entered = [t('old', '2026-09-30'), t('a', '2026-10-02'), t('b', '2026-10-02'), t('mid', '2026-10-01')];
    expect(sortByEntryDesc(entered).map((x) => x.id)).toEqual(['b', 'a', 'mid', 'old']);
  });

  it('does not mutate the list it is given', () => {
    const entered = [t('a', '2026-01-01'), t('b', '2026-02-01')];
    sortByEntryDesc(entered);
    expect(entered.map((x) => x.id)).toEqual(['a', 'b']);
  });
});

describe('sortTransactions by date', () => {
  const t = (id: string, date: string): Transaction => ({
    id, date, transactionType: 'Buy', assetClass: 'Stock', walletId: 'xp', assetId: 'a', amount: 1, rate: 1, currency: 'BRL',
  });
  const entered = [t('first', '2026-10-02'), t('second', '2026-10-02')];

  it('breaks a same-day tie by entry order, newest first when descending', () => {
    expect(sortTransactions(entered, 'date', 'desc').map((x) => x.id)).toEqual(['second', 'first']);
  });

  it('and oldest first when ascending', () => {
    expect(sortTransactions(entered, 'date', 'asc').map((x) => x.id)).toEqual(['first', 'second']);
  });
});

describe('groupLinkedTransactions', () => {
  const mk = (id: string, note?: string, linkGroupId?: string) =>
    ({ id, date: '2026-10-12', transactionType: 'Sell', assetClass: 'Crypto', walletId: 'w', assetId: 'a', amount: 1, rate: 1, currency: 'USD', note, linkGroupId }) as import('../types').Transaction;
  it('puts the trade first and its auto leg right after, even when a newest-first sort put the leg on top', () => {
    const list = [mk('withdraw'), mk('leg', 'Auto: stablecoin proceeds for sell of STRK', 'g'), mk('trade', 'Car', 'g')];
    expect(groupLinkedTransactions(list).map((t) => t.id)).toEqual(['withdraw', 'trade', 'leg']);
  });
});
