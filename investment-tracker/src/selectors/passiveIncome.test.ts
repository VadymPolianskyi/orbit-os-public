import { describe, it, expect } from 'vitest';
import type { AssetDef, Transaction, TransactionType } from '../types';
import { addMonths, incomeByCategory, incomeByMonth, incomeBySource, incomeByWallet, incomeByYear, incomeEvents, incomeSeasonality, incomeSummary } from './passiveIncome';

const ASSETS: AssetDef[] = [
  { id: 'brl', symbol: 'BRL', assetClass: 'Cash' },
  { id: 'brl-xp', symbol: 'BRL', assetClass: 'Stock' },
  { id: 'usd', symbol: 'USD', assetClass: 'Stock' },
  { id: 'cpts', symbol: 'CPTS11', assetClass: 'Stock' },
  { id: 'bbas', symbol: 'BBAS3', assetClass: 'Stock' },
  { id: 'tlt', symbol: 'TLT', assetClass: 'Stock' },
  { id: 'atom', symbol: 'ATOM', assetClass: 'Crypto' },
  { id: 'usdt', symbol: 'USDT', assetClass: 'Crypto' },
];
const WALLETS: Record<string, string> = { mp: 'Mercado Pago', xp: 'XP', ibkr: 'IBKR', keplr: 'Keplr', bingx: 'BingX' };
const walletName = (id: string) => WALLETS[id] ?? '—';

let seq = 0;
function t(date: string, type: TransactionType, walletId: string, assetId: string, amount: number, rate: number, sourceAssetId?: string): Transaction {
  const asset = ASSETS.find((a) => a.id === assetId)!;
  return { id: `t${seq++}`, date, transactionType: type, assetClass: asset.assetClass, walletId, assetId, amount, rate, currency: 'USD', ...(sourceAssetId ? { sourceAssetId } : {}) };
}

const TXNS: Transaction[] = [
  t('2025-03-10', 'Dividend', 'xp', 'brl-xp', 50, 0.2, 'cpts'), // FII, $10
  t('2025-03-20', 'Dividend', 'xp', 'brl-xp', 25, 0.2, 'bbas'), // Stock, $5
  t('2025-06-01', 'Dividend', 'ibkr', 'usd', 8, 1, 'tlt'), // ETF, $8
  t('2025-11-01', 'Interest', 'mp', 'brl', 100, 0.18), // savings, $18
  t('2026-02-01', 'Interest', 'xp', 'brl-xp', 20, 0.18), // broker cash, $3.6
  t('2026-03-10', 'Dividend', 'xp', 'brl-xp', 60, 0.18, 'cpts'), // FII, $10.8
  t('2026-04-01', 'Staking Reward', 'keplr', 'atom', 2, 5), // $10
  t('2026-05-01', 'Staking Reward', 'keplr', 'atom', 3, 0), // unvalued
  t('2026-06-01', 'Interest', 'bingx', 'usdt', 4, 1), // crypto interest, $4
  t('2026-06-02', 'Buy', 'xp', 'cpts', 1, 10), // not income
];
const events = incomeEvents(TXNS, ASSETS, walletName);

describe('incomeEvents', () => {
  it('keeps only income and classifies each payment', () => {
    expect(events).toHaveLength(9);
    expect(events.map((e) => e.category)).toEqual([
      'FII dividends',
      'Stock dividends',
      'ETF dividends',
      'Savings interest',
      'Broker cash interest',
      'FII dividends',
      'Staking rewards',
      'Staking rewards',
      'Crypto interest',
    ]);
  });

  it('names sources: payer for dividends, coin for staking, wallet + currency for interest', () => {
    const labels = new Set(events.map((e) => e.sourceLabel));
    expect(labels).toEqual(new Set(['CPTS11', 'BBAS3', 'TLT', 'Mercado Pago · BRL', 'XP · BRL', 'ATOM', 'BingX · USDT']));
    expect(events.find((e) => e.sourceLabel === 'CPTS11')?.sourceAssetId).toBe('cpts');
  });

  it('flags a payment recorded at a $0 rate as unvalued', () => {
    expect(events.filter((e) => e.unvalued).map((e) => e.units)).toEqual([3]);
  });
});

describe('incomeByMonth', () => {
  it('fills empty months up to the given month and keeps a trailing 12-month average', () => {
    const months = incomeByMonth(events, '2026-07');
    expect(months[0].month).toBe('2025-03');
    expect(months.at(-1)?.month).toBe('2026-07');
    expect(months).toHaveLength(17);
    expect(months[0].total).toBeCloseTo(15);
    expect(months[0].byCategory).toEqual({ 'FII dividends': 10, 'Stock dividends': 5 });
    expect(months[1].total).toBe(0);
    // 2026-02: trailing 12 months = 2025-03..2026-02 → 10+5+8+18+3.6 over 12
    const feb = months.find((m) => m.month === '2026-02')!;
    expect(feb.avg12).toBeCloseTo((15 + 8 + 18 + 3.6) / 12);
  });

  it('is empty with no income', () => {
    expect(incomeByMonth([], '2026-07')).toEqual([]);
  });

  it('addMonths wraps years', () => {
    expect(addMonths('2025-12', 1)).toBe('2026-01');
    expect(addMonths('2026-01', -1)).toBe('2025-12');
  });
});

describe('incomeByYear', () => {
  it('totals by year with growth against the previous year and marks the running year', () => {
    const years = incomeByYear(events, '2026-07-15');
    expect(years.map((y) => y.year)).toEqual(['2025', '2026']);
    expect(years[0].total).toBeCloseTo(41);
    expect(years[0].growthPct).toBeNull();
    expect(years[1].total).toBeCloseTo(28.4);
    expect(years[1].growthPct).toBeCloseTo((28.4 / 41 - 1) * 100);
    expect(years[1].partialMonths).toBe(7);
    expect(years[0].partialMonths).toBeUndefined();
  });
});

describe('incomeSummary', () => {
  it('compares the last 12 months and year-to-date against the same spans a year earlier', () => {
    const s = incomeSummary(events, '2026-07-15');
    expect(s.total).toBeCloseTo(69.4);
    expect(s.count).toBe(9);
    expect(s.sources).toBe(7);
    // 2025-07-16..2026-07-15
    expect(s.ttm).toBeCloseTo(18 + 3.6 + 10.8 + 10 + 4);
    expect(s.prevTtm).toBeCloseTo(23);
    expect(s.ytd).toBeCloseTo(28.4);
    expect(s.ytdLastYear).toBeCloseTo(23);
    expect(s.unvaluedCount).toBe(1);
  });
});

describe('breakdowns', () => {
  it('splits by category and wallet with shares summing to 1', () => {
    const cats = incomeByCategory(events);
    expect(cats[0]).toMatchObject({ key: 'FII dividends', count: 2 });
    expect(cats.reduce((s, c) => s + c.share, 0)).toBeCloseTo(1);
    const wallets = incomeByWallet(events, walletName);
    expect(wallets[0]).toMatchObject({ label: 'XP', count: 4 });
  });

  it('ranks sources with units, last-12-month total and unvalued count', () => {
    const sources = incomeBySource(events, '2026-07-15');
    expect(sources[0]).toMatchObject({ label: 'CPTS11', count: 2, kind: 'Dividend', first: '2025-03-10', last: '2026-03-10' });
    expect(sources[0].ttm).toBeCloseTo(10.8);
    const atom = sources.find((s) => s.label === 'ATOM')!;
    expect(atom).toMatchObject({ units: 5, unitSymbol: 'ATOM', unvaluedCount: 1, total: 10 });
  });

  it('builds a year × month grid', () => {
    const grid = incomeSeasonality(events);
    expect(grid.map((g) => g.year)).toEqual(['2025', '2026']);
    expect(grid[0].months[2]).toBeCloseTo(15);
    expect(grid[1].months[5]).toBeCloseTo(4);
  });
});
