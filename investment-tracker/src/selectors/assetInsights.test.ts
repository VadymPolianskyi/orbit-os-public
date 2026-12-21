import { describe, it, expect } from 'vitest';
import {
  assetIncomeEvents,
  assetIncomeByMonth,
  assetIncomeSummary,
  positionHistory,
  tradeStats,
  formatHoldingPeriod,
} from './assetInsights';
import { costBasisAcquisitions } from './portfolioSelectors';
import type { Transaction } from '../types';

let seq = 0;
function txn(p: Partial<Transaction> & Pick<Transaction, 'date' | 'transactionType' | 'amount' | 'rate'>): Transaction {
  return { id: `t${seq++}`, assetClass: 'Stock', walletId: 'xp', assetId: 'gmat3', currency: 'BRL', ...p };
}

describe('assetIncomeEvents', () => {
  it('attributes a dividend to its payer, not to the cash it landed in', () => {
    const div = txn({ date: '2026-05-10', transactionType: 'Dividend', assetId: 'brl', sourceAssetId: 'gmat3', amount: 50, rate: 0.2 });
    const brlInterest = txn({ date: '2026-05-11', transactionType: 'Interest', assetId: 'brl', amount: 10, rate: 0.2 });
    expect(assetIncomeEvents([div, brlInterest], 'gmat3').map((e) => [e.kind, e.valueUSD])).toEqual([['Dividend', 10]]);
    expect(assetIncomeEvents([div, brlInterest], 'brl').map((e) => e.kind)).toEqual(['Interest']);
  });

  it('counts staking rewards on the coin they are paid in', () => {
    const r = txn({ date: '2026-01-01', transactionType: 'Staking Reward', assetClass: 'Crypto', assetId: 'atom', amount: 2, rate: 5 });
    expect(assetIncomeEvents([r], 'atom')).toMatchObject([{ kind: 'Staking', valueUSD: 10 }]);
  });
});

describe('assetIncomeByMonth', () => {
  it('zero-fills months through today and runs a cumulative total', () => {
    const events = assetIncomeEvents(
      [
        txn({ date: '2026-08-10', transactionType: 'Dividend', assetId: 'brl', sourceAssetId: 'gmat3', amount: 10, rate: 1 }),
        txn({ date: '2026-10-10', transactionType: 'Dividend', assetId: 'brl', sourceAssetId: 'gmat3', amount: 5, rate: 1 }),
      ],
      'gmat3',
    );
    const rows = assetIncomeByMonth(events, '2026-11-22');
    expect(rows.map((r) => [r.month, r.total, r.cumulative])).toEqual([
      ['2026-08', 10, 10],
      ['2026-09', 0, 10],
      ['2026-10', 5, 15],
      ['2026-11', 0, 15],
    ]);
  });

  it('rolls over the year boundary', () => {
    const events = assetIncomeEvents([txn({ date: '2025-12-01', transactionType: 'Interest', amount: 1, rate: 1 })], 'gmat3');
    expect(assetIncomeByMonth(events, '2026-01-15').map((r) => r.month)).toEqual(['2025-12', '2026-01']);
  });
});

describe('assetIncomeSummary', () => {
  const div = (date: string, value: number) =>
    txn({ date, transactionType: 'Dividend', assetId: 'brl', sourceAssetId: 'gmat3', amount: value, rate: 1 });

  it('splits trailing twelve months from the year before', () => {
    const txns = [txn({ date: '2025-01-01', transactionType: 'Buy', amount: 100, rate: 10 })];
    const events = assetIncomeEvents([div('2025-06-01', 4), div('2026-02-01', 6), div('2026-11-01', 4)], 'gmat3');
    const s = assetIncomeSummary(events, '2026-11-22', positionHistory(txns, 'Stock'), 10, 20);
    expect(s).toMatchObject({ total: 14, count: 3, ttm: 10, prevTtm: 4, ttmCount: 2, lastDate: '2026-11-01', lastValue: 4 });
    expect(s.ttmPerUnit).toBeCloseTo(0.1);
    expect(s.yieldOnCost).toBeCloseTo(0.01);
    expect(s.currentYield).toBeCloseTo(0.005);
  });

  it('measures yield per unit held at each payment, so a sale does not inflate it', () => {
    // 100 units pay $10 (10c/unit); half are sold; 50 units pay $5 (10c/unit).
    const txns = [
      txn({ date: '2026-01-01', transactionType: 'Buy', amount: 100, rate: 1 }),
      txn({ date: '2026-06-15', transactionType: 'Sell', amount: 50, rate: 1 }),
    ];
    const events = assetIncomeEvents([div('2026-03-01', 10), div('2026-09-01', 5)], 'gmat3');
    const s = assetIncomeSummary(events, '2026-11-22', positionHistory(txns, 'Stock'), 1, 1);
    expect(s.ttmPerUnit).toBeCloseTo(0.2);
    expect(s.yieldOnCost).toBeCloseTo(0.2); // not $15 / 50 units = 30%
  });

  it('has no yield without a base', () => {
    expect(assetIncomeSummary([], '2026-11-22', [], 0, 0)).toMatchObject({ yieldOnCost: null, currentYield: null, lastDate: null });
  });
});

describe('positionHistory', () => {
  it('tracks quantity and ends on the same avg cost as costBasisAcquisitions', () => {
    const txns = [
      txn({ date: '2026-01-01', transactionType: 'Buy', amount: 100, rate: 1 }),
      txn({ date: '2026-02-01', transactionType: 'Buy', amount: 100, rate: 2 }),
      txn({ date: '2026-02-01', transactionType: 'Sell', amount: 50, rate: 3 }),
      txn({ date: '2026-03-01', transactionType: 'Buy', amount: 50, rate: 4 }),
    ];
    const pts = positionHistory(txns, 'Stock');
    expect(pts.map((p) => [p.date, p.quantity])).toEqual([
      ['2026-01-01', 100],
      ['2026-02-01', 150],
      ['2026-03-01', 200],
    ]);
    // Running average: 1.5 after the two buys, unchanged by the sale, then 50 more @ 4.
    expect(pts.at(-1)!.avgCost).toBeCloseTo(2.125);
    expect(pts.at(-1)!.avgCost).toBeCloseTo(costBasisAcquisitions(txns, 'Stock').avgCost);
  });
});

describe('tradeStats', () => {
  it('realizes sold units at the average cost', () => {
    const txns = [
      txn({ date: '2026-01-01', transactionType: 'Buy', amount: 10, rate: 2 }),
      txn({ date: '2026-03-01', transactionType: 'Buy', amount: 10, rate: 4 }),
      txn({ date: '2026-04-01', transactionType: 'Sell', amount: 5, rate: 5 }),
    ];
    const s = tradeStats(txns, 'Stock');
    expect(s).toMatchObject({ buys: 2, sells: 1, boughtUSD: 60, soldUSD: 25, highBuy: 4, lowBuy: 2, firstDate: '2026-01-01', lastDate: '2026-04-01' });
    expect(s.realizedPnL).toBeCloseTo(10);
  });

  it('realizes each sale at the average of the position open at that time', () => {
    const txns = [
      txn({ date: '2024-01-01', transactionType: 'Buy', amount: 1, rate: 4000 }),
      txn({ date: '2024-02-01', transactionType: 'Sell', amount: 1, rate: 3000 }),
      txn({ date: '2026-12-01', transactionType: 'Buy', amount: 1, rate: 1000 }),
      txn({ date: '2026-12-02', transactionType: 'Sell', amount: 1, rate: 1500 }),
    ];
    // −1000 on the first round trip, +500 on the second. A lifetime average
    // (2500) would have said +500 − 1000 the other way round.
    expect(tradeStats(txns, 'Stock').realizedPnL).toBeCloseTo(-500);
  });
});

describe('formatHoldingPeriod', () => {
  it.each([
    ['2026-11-10', '2026-11-22', '12d'],
    ['2026-06-01', '2026-11-22', '5m'],
    ['2024-08-25', '2026-11-22', '2y 2m'],
    ['2024-11-22', '2026-11-22', '2y'],
  ])('%s → %s = %s', (from, to, out) => {
    expect(formatHoldingPeriod(from, to)).toBe(out);
  });
});
