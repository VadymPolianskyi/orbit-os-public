import { describe, it, expect } from 'vitest';
import {
  futureValue,
  monthsToTarget,
  planInputsFrom,
  projectGrowth,
  scenarioSpread,
  typicalMonthlyContribution,
  walletFlows,
  walletPerformance,
  xirr,
} from './walletPerformance';
import { annualReturns, type PriceLookup, type YearlyReturn } from './returnSelectors';
import type { AssetDef, Transaction, TransactionType } from '../types';

// ── Fixtures ────────────────────────────────────────────────────────────────

const BRL: AssetDef = { id: 'brl', symbol: 'BRL', assetClass: 'Stock' };
const PRIO: AssetDef = { id: 'prio', symbol: 'PRIO3', assetClass: 'Stock' };
const USD: AssetDef = { id: 'usd', symbol: 'USD', assetClass: 'Stock' };
const ASSETS = [BRL, PRIO, USD];

let seq = 0;
function txn(date: string, transactionType: TransactionType, assetId: string, amount: number, rate: number): Transaction {
  const asset = ASSETS.find((a) => a.id === assetId)!;
  return { id: `t${seq++}`, date, transactionType, assetClass: asset.assetClass, walletId: 'xp', assetId, amount, rate, currency: 'BRL' };
}

/** BRL at a fixed USD rate; PRIO3 at a fixed BRL price (converted to USD like the page does). */
function lookup(usdPerBrl: number, prioBRL?: number): PriceLookup {
  return {
    priceAt: (symbol) => (symbol === 'PRIO3' && prioBRL !== undefined ? prioBRL * usdPerBrl : undefined),
    fxAt: (c) => (c === 'BRL' ? usdPerBrl : 1),
  };
}

const round = (n: number, dp = 2) => Math.round(n * 10 ** dp) / 10 ** dp;
const pct = (n: number | null, dp = 2) => (n === null ? null : Math.round(n * 100 * 10 ** dp) / 10 ** dp);

// ── XIRR ────────────────────────────────────────────────────────────────────

describe('xirr', () => {
  it('is 10% for 1000 in and 1100 out one year later', () => {
    expect(pct(xirr([{ date: '2025-01-01', amount: -1000 }, { date: '2026-01-01', amount: 1100 }]))).toBe(10);
  });

  it("matches the spreadsheet XIRR documentation example (37.34%)", () => {
    const r = xirr([
      { date: '2008-01-01', amount: -10000 },
      { date: '2008-03-01', amount: 2750 },
      { date: '2008-10-30', amount: 4250 },
      { date: '2009-02-15', amount: 3250 },
      { date: '2009-04-01', amount: 2750 },
    ]);
    expect(pct(r)).toBe(37.34);
  });

  it('is 0% for monthly deposits that never grew', () => {
    const flows = Array.from({ length: 24 }, (_, i) => ({
      date: `${2024 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}-05`,
      amount: -500,
    }));
    flows.push({ date: '2026-01-10', amount: 12000 });
    expect(xirr(flows)!).toBeCloseTo(0, 6);
  });

  it('handles a loss', () => {
    expect(pct(xirr([{ date: '2025-01-01', amount: -1000 }, { date: '2026-01-01', amount: 800 }]))).toBe(-20);
  });

  it('is null without a sign change', () => {
    expect(xirr([{ date: '2025-01-01', amount: -1000 }, { date: '2025-06-01', amount: -500 }])).toBeNull();
    expect(xirr([])).toBeNull();
  });
});

// ── Flows ───────────────────────────────────────────────────────────────────

describe('walletFlows', () => {
  it('takes a BRL deposit at exactly its reais amount when measuring in BRL', () => {
    // rate 0.19 USD/BRL on the day; the lookup says 0.2 — the BRL figure must not depend on either.
    const flows = walletFlows([txn('2025-03-10', 'Deposit', 'brl', 1000, 0.19)], ASSETS, lookup(0.2), 'BRL');
    expect(flows).toEqual([{ date: '2025-03-10', amount: -1000 }]);
  });

  it('takes a BRL deposit at its booked USD value when measuring in USD', () => {
    const flows = walletFlows([txn('2025-03-10', 'Deposit', 'brl', 1000, 0.19)], ASSETS, lookup(0.2), 'USD');
    expect(flows[0].amount).toBeCloseTo(-190, 6);
  });

  it('ignores Buy, Sell, Dividend, Interest and Comission — they stay inside the wallet', () => {
    const txns = [
      txn('2025-03-10', 'Buy', 'prio', 10, 8),
      txn('2025-03-10', 'Sell', 'brl', 400, 0.2),
      txn('2025-04-10', 'Dividend', 'brl', 20, 0.2),
      txn('2025-04-10', 'Interest', 'brl', 5, 0.2),
      txn('2025-04-10', 'Comission', 'brl', 5, 0.2),
    ];
    expect(walletFlows(txns, ASSETS, lookup(0.2, 40), 'BRL')).toEqual([]);
  });

  it('values a transfer from another wallet at market, not at the average cost booked as rate', () => {
    // MoveWalletForm books the source's average cost: 10 PRIO3 at $4 (= R$20). Market on the day: R$40.
    const flows = walletFlows([txn('2025-05-01', 'Rebalance-In', 'prio', 10, 4)], ASSETS, lookup(0.2, 40), 'BRL');
    expect(flows[0].amount).toBeCloseTo(-400, 6);
  });
});

// ── Headline figures ────────────────────────────────────────────────────────

describe('walletPerformance', () => {
  it('reports 10%/yr in BRL for one deposit that grew 10% in a year, whatever BRL/USD did', () => {
    const txns = [
      txn('2025-01-01', 'Deposit', 'brl', 1000, 0.2),
      txn('2025-01-01', 'Buy', 'prio', 25, 8), // 25 × R$40
      txn('2025-01-01', 'Sell', 'brl', 1000, 0.2),
    ];
    // A year later PRIO3 is R$44 (+10%) and the real has fallen to 0.16 USD.
    const perf = walletPerformance(txns, ASSETS, lookup(0.16, 44), 'BRL', '2026-01-01')!;
    expect(perf.annualized).toBe(true);
    expect(perf.currentValue).toBeCloseTo(1100, 6);
    expect(perf.netInvested).toBeCloseTo(1000, 6);
    expect(perf.gain).toBeCloseTo(100, 6);
    expect(pct(perf.moneyWeighted)).toBe(10);
    expect(pct(perf.timeWeighted)).toBe(10);
  });

  it('shows 0% — not a loss — for monthly deposits left in cash', () => {
    const txns = Array.from({ length: 18 }, (_, i) =>
      txn(`${2025 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}-05`, 'Deposit', 'brl', 500, 0.2),
    );
    const perf = walletPerformance(txns, ASSETS, lookup(0.2), 'BRL', '2026-07-01')!;
    expect(perf.netInvested).toBeCloseTo(9000, 6);
    expect(perf.moneyWeighted!).toBeCloseTo(0, 6);
    expect(perf.timeWeighted!).toBeCloseTo(0, 6);
  });

  it('does not annualise less than a year of history', () => {
    const txns = [
      txn('2026-01-01', 'Deposit', 'brl', 1000, 0.2),
      txn('2026-01-01', 'Buy', 'prio', 25, 8),
      txn('2026-01-01', 'Sell', 'brl', 1000, 0.2),
    ];
    // Six months later: +5% on the money. Annualised that would read ~10.3%.
    const perf = walletPerformance(txns, ASSETS, lookup(0.2, 42), 'BRL', '2026-07-01')!;
    expect(perf.annualized).toBe(false);
    expect(pct(perf.moneyWeighted)).toBe(5);
    expect(pct(perf.timeWeighted)).toBe(5);
  });

  it("uses the page's live value for today", () => {
    const txns = [txn('2025-01-01', 'Deposit', 'brl', 1000, 0.2)];
    const perf = walletPerformance(txns, ASSETS, lookup(0.2), 'BRL', '2026-01-01', 1050)!;
    expect(perf.currentValue).toBe(1050);
    expect(pct(perf.moneyWeighted)).toBe(5);
  });

  it('separates timing luck (XIRR) from holdings performance (TWR)', () => {
    // R$1000 in Jan, PRIO3 doubles in July, then R$10000 more goes in at the top and it falls back.
    const txns = [
      txn('2025-01-01', 'Deposit', 'brl', 1000, 0.2),
      txn('2025-01-01', 'Buy', 'prio', 100, 2), // R$10
      txn('2025-01-01', 'Sell', 'brl', 1000, 0.2),
      txn('2025-07-31', 'Deposit', 'brl', 10000, 0.2),
      txn('2025-07-31', 'Buy', 'prio', 500, 4), // R$20
      txn('2025-07-31', 'Sell', 'brl', 10000, 0.2),
    ];
    const prices: PriceLookup = {
      priceAt: (symbol, date) => (symbol === 'PRIO3' ? (date >= '2025-07-01' && date < '2026-01-01' ? 20 : 10) * 0.2 : undefined),
      fxAt: () => 0.2,
    };
    const perf = walletPerformance(txns, ASSETS, prices, 'BRL', '2026-01-01')!;
    // Holdings went 10 → 20 → 10: a time-weighted 0%.
    expect(perf.timeWeighted!).toBeCloseTo(0, 6);
    // But most of the money arrived at the top: a heavy money-weighted loss.
    expect(perf.moneyWeighted!).toBeLessThan(-0.4);
  });
});

describe('emptying the wallet', () => {
  it('does not let valuation noise on the leftover crumbs break the time-weighted chain', () => {
    // R$1000 in, +10% by month-end, then nearly everything withdrawn; the R$5 left
    // behind is valued at R$-1 (a rounding crumb on the cash side) the next day.
    const txns = [
      txn('2025-01-01', 'Deposit', 'brl', 1000, 0.2),
      txn('2025-01-01', 'Buy', 'prio', 25, 8),
      txn('2025-01-01', 'Sell', 'brl', 1000, 0.2),
      txn('2025-02-03', 'Sell', 'prio', 25, 8.8),
      txn('2025-02-03', 'Buy', 'brl', 1100, 0.2),
      txn('2025-02-03', 'Withdraw', 'brl', 1095, 0.2),
      txn('2025-02-04', 'Comission', 'brl', 6, 0.2),
    ];
    const perf = walletPerformance(txns, ASSETS, lookup(0.2, 44), 'BRL', '2025-06-01')!;
    expect(perf.timeWeighted).not.toBeNull();
    expect(perf.timeWeighted!).toBeGreaterThan(0.09);
  });
});

describe('crumbs and unlisted holdings', () => {
  const BOND: AssetDef = { id: 'bond', symbol: 'TESOURO IPCA 2050', assetClass: 'Stock' };
  const A = [...ASSETS, BOND];
  const t = (date: string, type: TransactionType, assetId: string, amount: number, rate: number): Transaction =>
    ({ id: `b${seq++}`, date, transactionType: type, assetClass: 'Stock', walletId: 'xp', assetId, amount, rate, currency: 'BRL' });
  const fx: PriceLookup = { priceAt: () => undefined, fxAt: (c) => (c === 'BRL' ? 0.2 : 1) };

  it('spreads an unlisted bond\'s accrual over the months it accrued, not onto the sale day', () => {
    // R$10,000 of bond bought in January (rate 0.2 USD/BRL ⇒ R$1,000 a unit), sold in
    // December at R$1,100. Mid-year it must be worth about half the gain, not nothing.
    const txns = [
      t('2025-01-01', 'Deposit', 'brl', 10000, 0.2),
      t('2025-01-01', 'Buy', 'bond', 10, 200),
      t('2025-01-01', 'Sell', 'brl', 10000, 0.2),
      t('2025-12-31', 'Sell', 'bond', 10, 220),
      t('2025-12-31', 'Buy', 'brl', 11000, 0.2),
    ];
    const series = walletPerformance(txns, A, fx, 'BRL', '2026-01-10')!.series;
    const july = series.find((p) => p.date === '2025-06-30')!;
    expect(july.value).toBeGreaterThan(10400);
    expect(july.value).toBeLessThan(10600);
  });

  it('keeps a stretch on the last few reais from setting the year\'s percentage', () => {
    // R$50k earns 8% by March and is withdrawn; R$300 left behind then "earns" 50%.
    const prices: PriceLookup = {
      priceAt: (s, d) => (s === 'PRIO3' ? (d < '2026-03-01' ? 10 : d < '2026-06-01' ? 10.8 : 16.2) * 0.2 : undefined),
      fxAt: () => 0.2,
    };
    const txns = [
      txn('2025-12-01', 'Deposit', 'brl', 50000, 0.2),
      txn('2025-12-01', 'Buy', 'prio', 5000, 2),
      txn('2025-12-01', 'Sell', 'brl', 50000, 0.2),
      txn('2026-03-10', 'Sell', 'prio', 4972, 2.16),
      txn('2026-03-10', 'Buy', 'brl', 53697.6, 0.2),
      txn('2026-03-10', 'Withdraw', 'brl', 53697.6, 0.2),
    ];
    const [y2026] = annualReturns(txns, ASSETS, prices, '2026-12-09', undefined, 'BRL').filter((r) => r.year === '2026');
    expect(round(y2026.returnPct!, 0)).toBe(8);
  });
});

describe('time-weighted annualisation', () => {
  it('annualises over the days money was at work, not the empty months after', () => {
    // +10% over a year invested, then everything withdrawn and a year of an empty wallet.
    const txns = [
      txn('2024-01-01', 'Deposit', 'brl', 1000, 0.2),
      txn('2024-01-01', 'Buy', 'prio', 25, 8),
      txn('2024-01-01', 'Sell', 'brl', 1000, 0.2),
      txn('2024-12-31', 'Sell', 'prio', 25, 8.8),
      txn('2024-12-31', 'Buy', 'brl', 1100, 0.2),
      txn('2024-12-31', 'Withdraw', 'brl', 1095, 0.2), // R$5 left behind
    ];
    const prices: PriceLookup = { priceAt: (s, d) => (s === 'PRIO3' ? (d < '2024-12-31' ? 40 : 44) * 0.2 : undefined), fxAt: () => 0.2 };
    const perf = walletPerformance(txns, ASSETS, prices, 'BRL', '2025-12-31')!;
    expect(perf.timeWeightedAnnualized).toBe(true);
    // Over the two calendar years it would read ~4.9%/yr.
    expect(round(perf.timeWeighted! * 100, 0)).toBe(10);
  });
});

describe('annualReturns in the wallet currency', () => {
  it('measures a BRL wallet in BRL, free of the exchange-rate swing', () => {
    const txns = [
      txn('2025-01-01', 'Deposit', 'brl', 1000, 0.2),
      txn('2025-01-01', 'Buy', 'prio', 25, 8),
      txn('2025-01-01', 'Sell', 'brl', 1000, 0.2),
    ];
    const prices: PriceLookup = {
      priceAt: (symbol, date) => (symbol === 'PRIO3' ? (date >= '2025-12-31' ? 44 : 40) * (date >= '2025-12-31' ? 0.16 : 0.2) : undefined),
      fxAt: (_c, date) => (date >= '2025-12-31' ? 0.16 : 0.2),
    };
    const [y2025] = annualReturns(txns, ASSETS, prices, '2026-01-01', undefined, 'BRL');
    expect(y2025.netFlow).toBeCloseTo(1000, 6);
    expect(y2025.endValue).toBeCloseTo(1100, 6);
    expect(pct(y2025.returnPct! / 100)).toBe(10);
    // The same year in USD lost money: 1100 × 0.16 = 176 vs 200 in.
    const [usd] = annualReturns(txns, ASSETS, prices, '2026-01-01');
    expect(usd.returnPct!).toBeLessThan(0);
  });
});

// ── Planning ────────────────────────────────────────────────────────────────

describe('planning', () => {
  it('matches the closed-form future value of an annuity', () => {
    const r = 0.1;
    const rm = 1.1 ** (1 / 12) - 1;
    const n = 120;
    const expected = 5000 * (1 + rm) ** n + 1000 * (((1 + rm) ** n - 1) / rm);
    expect(futureValue(5000, 1000, r, n)).toBeCloseTo(expected, 6);
    // and the month-by-month loop agrees
    let v = 5000;
    for (let i = 0; i < n; i++) v = v * (1 + rm) + 1000;
    expect(futureValue(5000, 1000, r, n)).toBeCloseTo(v, 6);
  });

  it('is plain addition at 0%', () => {
    expect(futureValue(100, 50, 0, 12)).toBeCloseTo(700, 9);
  });

  it('projects three ordered scenarios and the money put in', () => {
    const pts = projectGrowth({ startValue: 1000, monthly: 100, annualRate: 0.1, spread: 0.03, years: 5 });
    expect(pts).toHaveLength(61);
    const end = pts[60];
    expect(end.contributed).toBe(7000);
    expect(end.pessimistic).toBeLessThan(end.expected);
    expect(end.expected).toBeLessThan(end.optimistic);
  });

  it('finds the month a target is reached', () => {
    expect(monthsToTarget(0, 1000, 0, 12000)).toBe(12);
    expect(monthsToTarget(20000, 0, 0.1, 10000)).toBe(0);
    expect(monthsToTarget(0, 0, 0, 1)).toBeNull();
  });

  it('takes the median of the last 12 months, counting empty months as 0', () => {
    const flows = [
      ...Array.from({ length: 10 }, (_, i) => ({ date: `2026-${String(i + 1).padStart(2, '0')}-05`, amount: -1000 })),
      { date: '2026-05-20', amount: -50000 }, // one lump sum does not set the plan
      { date: '2026-12-01', amount: -9999 }, // current month is excluded
    ];
    expect(typicalMonthlyContribution(flows, '2026-12-09')).toBe(1000);
  });

  it('derives the scenario spread from full-year returns, within 2–10 pp', () => {
    const y = (returnPct: number, isPartial = false) => ({ returnPct, isPartial }) as YearlyReturn;
    expect(scenarioSpread([y(10)])).toBe(0.03);
    expect(scenarioSpread([y(10), y(10.5)])).toBe(0.02);
    expect(scenarioSpread([y(-30), y(60)])).toBe(0.1);
    expect(scenarioSpread([y(5), y(15), y(99, true)])).toBeCloseTo(0.0707, 4);
  });
});

describe('planInputsFrom', () => {
  it("hands the Plan page the wallet's value, usual deposit, rate and spread", () => {
    const txns = Array.from({ length: 24 }, (_, i) =>
      txn(`${2025 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}-05`, 'Deposit', 'brl', 500, 0.2),
    );
    const perf = walletPerformance(txns, ASSETS, lookup(0.2), 'BRL', '2026-12-09', 12345.678)!;
    const years = annualReturns(txns, ASSETS, lookup(0.2), '2026-12-09', undefined, 'BRL');
    const inputs = planInputsFrom(perf, years, '2026-12-09');
    expect(inputs.currentValue).toBe(12345.68);
    expect(inputs.monthly).toBe(500);
    expect(inputs.annualRate).not.toBeNull();
    expect(inputs.fullYears).toBe(0); // 2025 starts on 5 Jan (partial), 2026 is running
    expect(inputs.spread).toBe(0.03);
    expect(inputs.shortHistory).toBe(false);
  });
});
