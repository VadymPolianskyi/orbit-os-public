import { describe, it, expect } from 'vitest';
import { annualReturns, type PriceLookup } from './returnSelectors';
import type { AssetDef, Transaction, TransactionType } from '../types';

// ── Fixtures ────────────────────────────────────────────────────────────────

const GOLD: AssetDef = { id: 'gold', symbol: 'Gold', assetClass: 'Metals' };
const STOCK: AssetDef = { id: 'stk', symbol: 'ACME', assetClass: 'Stock' };
const USD: AssetDef = { id: 'usd', symbol: 'USD', assetClass: 'Stock' };
const ASSETS = [GOLD, STOCK, USD];

let seq = 0;
function txn(date: string, transactionType: TransactionType, assetId: string, amount: number, rate: number): Transaction {
  const asset = ASSETS.find((a) => a.id === assetId)!;
  return { id: `t${seq++}`, date, transactionType, assetClass: asset.assetClass, walletId: 'w1', assetId, amount, rate, currency: 'USD' };
}

/** No market history at all — every asset falls back to its last recorded rate. */
const NO_MARKET: PriceLookup = { priceAt: () => undefined, fxAt: () => 1 };

/** Fixed market price per symbol, so valuations are predictable. */
function marketAt(prices: Record<string, number>): PriceLookup {
  return { priceAt: (symbol) => prices[symbol], fxAt: () => 1 };
}

const round = (n: number | null, dp = 2) => (n === null ? null : Math.round(n * 10 ** dp) / 10 ** dp);

// ── The regression this whole rewrite exists for ────────────────────────────

describe('a position closed out early in the year', () => {
  // Deposit 10g gold at $87.232 (Aug 2024), withdraw all 10g at $111.346 (2 Jan 2026).
  // A real +$241.14 gain. The old implementation reported -100%: it ignored
  // Withdraw as a flow, so the position looked like it evaporated.
  const txns = [
    txn('2024-08-07', 'Deposit', 'gold', 10, 87.232),
    txn('2026-01-02', 'Withdraw', 'gold', 10, 111.346),
  ];

  const rows = annualReturns(txns, ASSETS, NO_MARKET, '2026-07-28');
  const y2026 = rows.find((r) => r.year === '2026')!;

  it('reports the gain, not a total loss — spread over the years the gold was held', () => {
    // With no market feed the gold is interpolated between its two traded prices,
    // so the +$241.14 accrues across 2024–2026 instead of appearing on the sale day.
    const total = rows.reduce((sum, r) => sum + r.profitUSD, 0);
    expect(round(total)).toBe(241.14);
    for (const r of rows) expect(r.returnPct!).toBeGreaterThan(0);
  });

  it('chains the yearly returns into the whole holding return', () => {
    // (1113.46 / 872.32) − 1 = 27.6% over the whole holding.
    const chained = rows.reduce((g, r) => g * (1 + r.returnPct! / 100), 1) - 1;
    expect(round(chained * 100, 1)).toBe(27.6);
  });

  it('ends the period at the exit, not at year end', () => {
    expect(y2026.periodEnd).toBe('2026-01-02');
    expect(y2026.isPartial).toBe(true);
  });

  it('counts the exit proceeds as an outflow', () => {
    expect(round(y2026.netFlow)).toBe(-1113.46);
    expect(round(y2026.endValue)).toBe(0);
  });

  it('covers every year the position was held, and none after it was sold', () => {
    // 2025 belongs: the gold was held right through it. 2027 must not appear.
    expect(rows.map((r) => r.year)).toEqual(['2024', '2025', '2026']);
  });

  it('reports a flat year for a year with no activity and no price change', () => {
    // Priced from a flat market instead of interpolated trades: nothing moves in 2025.
    const flat = annualReturns(txns, ASSETS, marketAt({ Gold: 87.232 }), '2026-07-28');
    const y2025 = flat.find((r) => r.year === '2025')!;
    expect(round(y2025.startValue)).toBe(872.32);
    expect(round(y2025.endValue)).toBe(872.32);
    expect(round(y2025.returnPct!, 2)).toBe(0);
  });
});

// ── Flow classification ─────────────────────────────────────────────────────

describe('buys and sells are internal, not contributions', () => {
  it('treats cash converted into a security as no flow at all', () => {
    // $1,000 deposited, then spent on 10 shares at $100. Nothing was
    // contributed by the buy, and the portfolio is still worth $1,000.
    const txns = [
      txn('2025-01-01', 'Deposit', 'usd', 1000, 1),
      txn('2025-06-01', 'Buy', 'stk', 10, 100),
      txn('2025-06-01', 'Sell', 'usd', 1000, 1),
    ];
    const [y] = annualReturns(txns, ASSETS, marketAt({ ACME: 100 }), '2025-12-31');
    expect(round(y.netFlow)).toBe(1000); // the deposit only
    expect(round(y.profitUSD)).toBe(0);
    expect(round(y.returnPct!, 2)).toBe(0);
  });

  it('records a real gain when the security appreciates', () => {
    const txns = [
      txn('2025-01-01', 'Deposit', 'usd', 1000, 1),
      txn('2025-01-01', 'Buy', 'stk', 10, 100),
      txn('2025-01-01', 'Sell', 'usd', 1000, 1),
    ];
    const [y] = annualReturns(txns, ASSETS, marketAt({ ACME: 130 }), '2025-12-31');
    expect(round(y.endValue)).toBe(1300);
    expect(round(y.profitUSD)).toBe(300);
    expect(round(y.returnPct!, 1)).toBe(30);
  });

  it('leaves interest in the return rather than in the flows', () => {
    const txns = [
      txn('2025-01-01', 'Deposit', 'usd', 1000, 1),
      txn('2025-07-01', 'Interest', 'usd', 50, 1),
    ];
    const [y] = annualReturns(txns, ASSETS, NO_MARKET, '2025-12-31');
    expect(round(y.netFlow)).toBe(1000);
    expect(round(y.profitUSD)).toBe(50);
  });
});

// ── Modified Dietz weighting ────────────────────────────────────────────────

describe('time-weighting of mid-period flows', () => {
  it('measures a mid-year contribution only from when it arrived', () => {
    // $1,000 held all year, $1,000 added at the midpoint, $200 earned in December.
    // Linked: 0% on $1,000 until July, then +10% on $2,000 — the year is +10%.
    // (Modified Dietz used to say ~13.3%, dividing by an average capital of $1,500.)
    const txns = [
      txn('2024-01-01', 'Deposit', 'usd', 1000, 1),
      txn('2025-07-02', 'Deposit', 'usd', 1000, 1),
      txn('2025-12-31', 'Interest', 'usd', 200, 1),
    ];
    const y2025 = annualReturns(txns, ASSETS, NO_MARKET, '2025-12-31').find((r) => r.year === '2025')!;
    expect(round(y2025.startValue)).toBe(1000);
    expect(round(y2025.endValue)).toBe(2200);
    expect(round(y2025.returnPct!, 2)).toBe(10);
  });

  it('gives a flow arriving on the closing day no weight', () => {
    const txns = [
      txn('2024-01-01', 'Deposit', 'usd', 1000, 1),
      txn('2025-12-31', 'Deposit', 'usd', 500, 1),
    ];
    const y2025 = annualReturns(txns, ASSETS, NO_MARKET, '2025-12-31').find((r) => r.year === '2025')!;
    // Base stays 1000; the late deposit had no time to earn anything.
    expect(round(y2025.profitUSD)).toBe(0);
    expect(round(y2025.returnPct!, 2)).toBe(0);
  });

  it('handles a position opened and closed on the same day without dividing by zero', () => {
    // In for a day: $500 in, $20 earned, $520 back out — a $20 gain over a
    // zero-length period, which must not produce NaN or Infinity.
    const txns = [
      txn('2025-03-05', 'Deposit', 'usd', 500, 1),
      txn('2025-03-05', 'Interest', 'usd', 20, 1),
      txn('2025-03-05', 'Withdraw', 'usd', 520, 1),
    ];
    const [y] = annualReturns(txns, ASSETS, NO_MARKET, '2025-12-31');
    expect(y.periodStart).toBe('2025-03-05');
    expect(y.periodEnd).toBe('2025-03-05');
    expect(round(y.endValue)).toBe(0);
    expect(round(y.profitUSD)).toBe(20);
    expect(y.returnPct === null || Number.isFinite(y.returnPct)).toBe(true);
  });
});

// ── Most of the money leaves early in the year ─────────────────────────────

describe('a year in which most of the wallet is withdrawn early', () => {
  // Reported on XP: R$50k carried into the year, ~8% made by March, nearly all
  // withdrawn, small deposits later. Modified Dietz divided the R$4k gain by the
  // year's *average* capital (~R$8k) and showed "+51% YTD".
  const STK: AssetDef = STOCK;
  const prices = (date: string) => (date < '2026-03-01' ? 100 : 108); // +8% in Feb, flat after
  const lookup: PriceLookup = { priceAt: (s, d) => (s === STK.symbol ? prices(d) : undefined), fxAt: () => 1 };
  const txns = [
    txn('2025-06-01', 'Deposit', 'usd', 50000, 1),
    txn('2025-06-01', 'Buy', 'stk', 500, 100),
    txn('2025-06-01', 'Sell', 'usd', 50000, 1),
    txn('2026-03-10', 'Sell', 'stk', 495, 108),
    txn('2026-03-10', 'Buy', 'usd', 53460, 1),
    txn('2026-03-10', 'Withdraw', 'usd', 53460, 1),
    txn('2026-06-05', 'Deposit', 'usd', 300, 1),
    txn('2026-09-05', 'Deposit', 'usd', 300, 1),
  ];

  it('reports the ~8% actually made, not the average-capital blow-up', () => {
    const y2026 = annualReturns(txns, ASSETS, lookup, '2026-12-09').find((r) => r.year === '2026')!;
    expect(round(y2026.startValue)).toBe(50000);
    expect(round(y2026.profitUSD)).toBe(4000);
    expect(round(y2026.returnPct!, 1)).toBe(8);
  });
});

// ── Guards against nonsense output ──────────────────────────────────────────

describe('unreliable periods report money instead of a percentage', () => {
  it('does not flip a withdrawal larger than the holding into a fake gain or loss', () => {
    // $1,000 carried in, $1,100 pulled out on day two (more than was there), $100
    // added only in December. Nothing was earned, so whatever is reported must not
    // be a confident non-zero percentage.
    const txns = [
      txn('2024-06-01', 'Deposit', 'usd', 1000, 1),
      txn('2025-01-02', 'Withdraw', 'usd', 1100, 1),
      txn('2025-12-01', 'Deposit', 'usd', 100, 1),
    ];
    const y2025 = annualReturns(txns, ASSETS, NO_MARKET, '2025-12-31').find((r) => r.year === '2025')!;
    expect(y2025.returnPct === null || Math.abs(y2025.returnPct) < 1e-9).toBe(true);
    expect(Number.isFinite(y2025.profitUSD)).toBe(true);
  });

  it('still offers a percentage when a large flow leaves capital employed positive', () => {
    // In and straight back out on consecutive days: average capital is small
    // but real, and Modified Dietz copes — this must NOT be suppressed.
    const txns = [
      txn('2024-01-01', 'Deposit', 'usd', 100, 1),
      txn('2025-01-02', 'Deposit', 'usd', 5000, 1),
      txn('2025-01-03', 'Withdraw', 'usd', 5000, 1),
      txn('2025-12-31', 'Interest', 'usd', 10, 1),
    ];
    const y2025 = annualReturns(txns, ASSETS, NO_MARKET, '2025-12-31').find((r) => r.year === '2025')!;
    expect(round(y2025.profitUSD)).toBe(10);
    expect(y2025.returnPct).not.toBeNull();
    expect(y2025.returnPct!).toBeGreaterThan(0);
  });

  it('never divides by a zero base', () => {
    const txns = [txn('2025-05-01', 'Deposit', 'usd', 0, 1)];
    for (const r of annualReturns(txns, ASSETS, NO_MARKET, '2025-12-31')) {
      expect(r.returnPct === null || Number.isFinite(r.returnPct)).toBe(true);
    }
  });

  it('returns nothing at all for an empty transaction set', () => {
    expect(annualReturns([], ASSETS, NO_MARKET, '2025-12-31')).toEqual([]);
  });

  it('skips years in a gap where nothing was held', () => {
    const txns = [
      txn('2023-06-01', 'Deposit', 'usd', 100, 1),
      txn('2023-07-01', 'Withdraw', 'usd', 100, 1),
      txn('2026-01-05', 'Deposit', 'usd', 200, 1),
    ];
    const years = annualReturns(txns, ASSETS, NO_MARKET, '2026-06-01').map((r) => r.year);
    expect(years).toEqual(['2023', '2026']);
  });
});

// ── Disclosure of estimated pricing ─────────────────────────────────────────

describe('estimatedShare', () => {
  it('is 1 when nothing held has a market listing', () => {
    const txns = [txn('2025-01-01', 'Deposit', 'gold', 10, 100)];
    const [y] = annualReturns(txns, ASSETS, NO_MARKET, '2025-12-31');
    expect(round(y.endValue)).toBe(1000);
    expect(y.estimatedShare).toBe(1);
  });

  it('is 0 when every holding is priced from market history', () => {
    const txns = [txn('2025-01-01', 'Buy', 'stk', 10, 100)];
    const [y] = annualReturns(txns, ASSETS, marketAt({ ACME: 120 }), '2025-12-31');
    expect(round(y.endValue)).toBe(1200);
    expect(y.estimatedShare).toBe(0);
  });
});

// ── Recorded valuations (the Snapshot series) ───────────────────────────────

describe('recordedValueAt takes precedence over pricing each holding', () => {
  // Why this exists: reconstructing a crypto class coin-by-coin put one year's
  // value at $106,784 against a recorded $44,759, because Yahoo's STRK-USD is a
  // different token from Starknet ($7.73 vs ~$0.50 in Dec 2024). When a
  // recorded total exists it is an observation, not a guess, so it wins.
  const txns = [
    txn('2024-01-01', 'Deposit', 'stk', 100, 10), // $1,000 in
    txn('2025-06-01', 'Deposit', 'stk', 50, 10), // $500 more
  ];
  // A recorded series that disagrees with any per-holding pricing. Starts the
  // day the first deposit lands, as a real daily series would.
  const recorded = {
    firstDate: '2023-12-31',
    lastDate: '2025-12-31',
    valueAt: (date: string): number | undefined =>
      date < '2023-12-31' ? undefined : date < '2024-01-01' ? 0 : date < '2025-01-01' ? 1400 : 2500,
  };

  it('uses the recorded total for both period boundaries', () => {
    const rows = annualReturns(txns, ASSETS, marketAt({ ACME: 999 }), '2025-12-31', recorded);
    const y2024 = rows.find((r) => r.year === '2024')!;
    expect(round(y2024.startValue)).toBe(0); // the day before the opening deposit
    expect(round(y2024.endValue)).toBe(1400);
    expect(round(y2024.profitUSD)).toBe(400); // 1400 - 0 - 1000
  });

  it('does not double-count a contribution landing on the opening day', () => {
    // BMV comes from the day before, so the Jan 1 deposit is a flow only.
    const rows = annualReturns(txns, ASSETS, NO_MARKET, '2025-12-31', recorded);
    const y2024 = rows.find((r) => r.year === '2024')!;
    expect(round(y2024.netFlow)).toBe(1000);
    expect(round(y2024.startValue)).toBe(0);
  });

  it('ignores the market price entirely, however wrong it is', () => {
    const cheap = annualReturns(txns, ASSETS, marketAt({ ACME: 1 }), '2025-12-31', recorded);
    const silly = annualReturns(txns, ASSETS, marketAt({ ACME: 100000 }), '2025-12-31', recorded);
    expect(cheap.map((r) => round(r.endValue))).toEqual(silly.map((r) => round(r.endValue)));
  });

  it('reports nothing as estimated, since nothing was inferred', () => {
    const rows = annualReturns(txns, ASSETS, NO_MARKET, '2025-12-31', recorded);
    for (const r of rows) expect(r.estimatedShare).toBe(0);
  });

  it('still satisfies profit = end - start - netFlow', () => {
    const rows = annualReturns(txns, ASSETS, NO_MARKET, '2025-12-31', recorded);
    for (const r of rows) {
      expect(round(r.profitUSD)).toBe(round(r.endValue - r.startValue - r.netFlow));
    }
  });

  it('reports only the years the recorded series actually covers', () => {
    // The point of clamping: 2024 held real positions, but with no recorded
    // valuation for it the only alternative is to carry them at a stale
    // transaction price. For a volatile class that invents a number — which is
    // how a crypto year came to read +197.6% on a $106k valuation that never
    // existed. Better to show nothing for that year than to make one up.
    const late = {
      firstDate: '2025-01-01',
      lastDate: '2025-12-31',
      valueAt: (date: string): number | undefined => (date < '2025-01-01' ? undefined : 2500),
    };
    const rows = annualReturns(txns, ASSETS, marketAt({ ACME: 12 }), '2025-12-31', late);
    expect(rows.map((r) => r.year)).toEqual(['2025']);
  });

  it('reports every year when no recorded series is supplied', () => {
    const rows = annualReturns(txns, ASSETS, marketAt({ ACME: 12 }), '2025-12-31');
    expect(rows.map((r) => r.year)).toEqual(['2024', '2025']);
  });
});

// ── Internal consistency ────────────────────────────────────────────────────

describe('consistency invariants', () => {
  const txns = [
    txn('2024-02-01', 'Deposit', 'usd', 2000, 1),
    txn('2024-03-01', 'Buy', 'stk', 10, 100),
    txn('2024-03-01', 'Sell', 'usd', 1000, 1),
    txn('2025-04-01', 'Deposit', 'usd', 500, 1),
    txn('2025-09-01', 'Withdraw', 'usd', 300, 1),
    txn('2026-02-01', 'Sell', 'stk', 10, 150),
    txn('2026-02-01', 'Buy', 'usd', 1500, 1),
  ];
  const rows = annualReturns(txns, ASSETS, marketAt({ ACME: 150 }), '2026-06-30');

  it('satisfies profit = end - start - netFlow for every period', () => {
    for (const r of rows) {
      expect(round(r.profitUSD)).toBe(round(r.endValue - r.startValue - r.netFlow));
    }
  });

  it('chains periods — each start equals the previous end', () => {
    for (let i = 1; i < rows.length; i++) {
      expect(round(rows[i].startValue)).toBe(round(rows[i - 1].endValue));
    }
  });

  it('reconciles total profit with total value change less total flows', () => {
    const totalProfit = rows.reduce((s, r) => s + r.profitUSD, 0);
    const totalFlow = rows.reduce((s, r) => s + r.netFlow, 0);
    const finalValue = rows[rows.length - 1].endValue;
    expect(round(totalProfit)).toBe(round(finalValue - totalFlow));
  });
});
