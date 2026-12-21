import { describe, it, expect } from 'vitest';
import { assetHoldings, costBasisAcquisitions, cryptoAvgCost, gainLossByClass, debtByCounterparty, dividendTotalsByAsset, avgMonthlyDividendsByAsset, classPnL, applyLandValuation, longestRecordingGap, breakSeriesAtGaps } from './portfolioSelectors';
import { landPlotValueUSD } from '../utils/land';
import type { AssetDef, Transaction, TransactionType } from '../types';

// ── Fixtures ────────────────────────────────────────────────────────────────

const COIN: AssetDef = { id: 'coin', symbol: 'ZK', assetClass: 'Crypto' };
const ASSETS = [COIN];

let seq = 0;
function txn(date: string, transactionType: TransactionType, walletId: string, amount: number, rate: number, linkGroupId?: string): Transaction {
  return { id: `t${seq++}`, date, transactionType, assetClass: 'Crypto', walletId, assetId: 'coin', amount, rate, currency: 'USD', linkGroupId };
}

function holding(transactions: Transaction[]) {
  return assetHoldings(transactions, ASSETS).find((h) => h.assetId === 'coin')!;
}

// ── The regression this fix exists for ──────────────────────────────────────

describe('moving an asset between wallets preserves cost basis', () => {
  // Bought 20 units across two lots in Wallet A (10 @ $5, 10 @ $15 -> avg $10),
  // then moved 15 units to Wallet B via a Rebalance pair valued at the FROM
  // wallet's own avg cost ($10), exactly as MoveWalletForm now books it.
  const buys = [
    txn('2024-01-01', 'Buy', 'walletA', 10, 5),
    txn('2024-02-01', 'Buy', 'walletA', 10, 15),
  ];
  const rebalance = [
    txn('2024-03-01', 'Rebalance-Out', 'walletA', 15, 10, 'move-1'),
    txn('2024-03-01', 'Rebalance-In', 'walletB', 15, 10, 'move-1'),
  ];
  const all = [...buys, ...rebalance];

  it('gives the destination wallet a correct total cost instead of "—" (zero)', () => {
    const walletBOnly = all.filter((t) => t.walletId === 'walletB');
    const h = holding(walletBOnly);
    expect(h.quantity).toBeCloseTo(15, 6);
    expect(h.avgBuyPrice).toBeCloseTo(10, 6);
    expect(h.costBasis).toBeCloseTo(150, 6); // 15 * avgBuyPrice, via heldCostBasis math below
  });

  it('leaves the source wallet\'s remaining cost basis correct after a partial move', () => {
    const walletAOnly = all.filter((t) => t.walletId === 'walletA');
    const h = holding(walletAOnly);
    expect(h.quantity).toBeCloseTo(5, 6); // 20 bought - 15 moved out
    expect(h.avgBuyPrice).toBeCloseTo(10, 6); // unaffected by Rebalance-Out
  });

  it('keeps the whole-portfolio average cost invariant across the move (no invented gain/loss)', () => {
    const h = holding(all);
    expect(h.quantity).toBeCloseTo(20, 6); // net unaffected by an internal transfer
    expect(h.avgBuyPrice).toBeCloseTo(10, 6); // still the true blended cost of the two original lots
  });

  it('would have shown zero cost basis for the destination wallet before this fix (Buy-only)', () => {
    // Sanity check on the fixture: Wallet B has no Buy rows of its own, only
    // the Rebalance-In leg — this is exactly the "Total cost: —" bug.
    const walletBOnly = all.filter((t) => t.walletId === 'walletB');
    const buysOnly = walletBOnly.filter((t) => t.transactionType === 'Buy');
    expect(buysOnly).toHaveLength(0);
  });
});

describe('a wallet move booked with a stale/wrong rate (data from before MoveWalletForm valued transfers at cost)', () => {
  // True historical cost: 20 units bought at $10 avg. But this move was
  // booked (as MoveWalletForm used to, before it carried cost basis forward)
  // at $1 -- today's live price on the move date, not the $10 actually paid.
  const buys = [
    txn('2024-01-01', 'Buy', 'walletA', 10, 5),
    txn('2024-02-01', 'Buy', 'walletA', 10, 15),
  ];
  const badRebalance = [
    txn('2024-03-01', 'Rebalance-Out', 'walletA', 20, 1, 'move-bad'),
    txn('2024-03-01', 'Rebalance-In', 'walletB', 20, 1, 'move-bad'),
  ];
  const all = [...buys, ...badRebalance];

  it('does not let the bad rate corrupt the whole-portfolio average cost', () => {
    // Both legs are in scope here, so the Rebalance-In is excluded from cost
    // basis entirely (the paired Rebalance-Out is visible) -- only the
    // original $10-avg Buy rows count, regardless of what rate the transfer
    // itself used.
    const h = holding(all);
    expect(h.quantity).toBeCloseTo(20, 6);
    expect(h.avgBuyPrice).toBeCloseTo(10, 6);
  });

  it('still surfaces the bad rate when scoped to just the destination wallet', () => {
    // Only the Rebalance-In leg is in scope, so it's the only cost record
    // available -- this is exactly why the stale rate needs a data repair
    // (fixRebalanceCostBasis migration), not just this selector fix.
    const walletBOnly = all.filter((t) => t.walletId === 'walletB');
    const h = holding(walletBOnly);
    expect(h.avgBuyPrice).toBeCloseTo(1, 6);
  });
});

describe('a zero-cost position (e.g. an airdrop) moved between wallets', () => {
  const txns = [
    txn('2024-01-01', 'Buy', 'walletA', 100, 0),
    txn('2024-06-01', 'Rebalance-Out', 'walletA', 100, 0, 'move-2'),
    txn('2024-06-01', 'Rebalance-In', 'walletB', 100, 0, 'move-2'),
  ];

  it('keeps the destination wallet\'s cost basis at zero rather than falling back to a live price', () => {
    const walletBOnly = txns.filter((t) => t.walletId === 'walletB');
    const h = holding(walletBOnly);
    expect(h.quantity).toBeCloseTo(100, 6);
    expect(h.avgBuyPrice).toBe(0);
    expect(h.costBasis).toBe(0);
  });
});

// ── I3: Deposit and zero-cost income in average cost ───────────────────────

describe('assetHoldings average cost matches cryptoAvgCost', () => {
  it('counts a crypto Deposit (fiat→crypto purchase) toward avg cost, like cryptoAvgCost', () => {
    const txns = [
      txn('2024-01-01', 'Deposit', 'walletA', 10, 100),
      txn('2024-02-01', 'Buy', 'walletA', 10, 200),
    ];
    const h = holding(txns);
    expect(h.quantity).toBeCloseTo(20, 6);
    expect(h.avgBuyPrice).toBeCloseTo(150, 6);
    expect(h.costBasis).toBeCloseTo(3000, 6);
    expect(cryptoAvgCost(txns, 'coin')).toBeCloseTo(h.avgBuyPrice, 6);
  });

  it('gives a Deposit-only crypto position a real avg cost instead of 0', () => {
    const h = holding([txn('2024-01-01', 'Deposit', 'walletA', 2, 50)]);
    expect(h.avgBuyPrice).toBeCloseTo(50, 6);
    expect(h.costBasis).toBeCloseTo(100, 6);
  });

  it('treats staking rewards / interest as zero-cost units: quantity up, total cost unchanged', () => {
    const txns = [
      txn('2024-01-01', 'Buy', 'walletA', 10, 10),
      txn('2024-02-01', 'Staking Reward', 'walletA', 1, 12),
      txn('2024-03-01', 'Interest', 'walletA', 1, 11),
    ];
    const h = holding(txns);
    expect(h.quantity).toBeCloseTo(12, 6);
    expect(h.costBasis).toBeCloseTo(100, 6); // still only what was paid
    expect(h.avgBuyPrice).toBeCloseTo(100 / 12, 6);
    expect(cryptoAvgCost(txns, 'coin')).toBeCloseTo(h.avgBuyPrice, 6);
  });

  it('still ignores a paired Rebalance-In in cryptoAvgCost when both legs are visible', () => {
    const txns = [
      txn('2024-01-01', 'Buy', 'walletA', 10, 10),
      txn('2024-03-01', 'Rebalance-Out', 'walletA', 10, 1, 'mv'),
      txn('2024-03-01', 'Rebalance-In', 'walletB', 10, 1, 'mv'),
    ];
    expect(cryptoAvgCost(txns, 'coin')).toBeCloseTo(10, 6);
    expect(cryptoAvgCost(txns.filter((t) => t.walletId === 'walletB'), 'coin')).toBeCloseTo(1, 6);
  });

  it('does not treat a Deposit into a plain non-crypto asset as a purchase', () => {
    // This used to use Land as the example, which turned out to be the one
    // class where a Deposit IS a unit purchase — see the Land suite below for
    // why. Metals keeps the original point: bullion arriving by deposit (a
    // gift, a transfer in) is not money spent on it.
    const bullion: AssetDef = { id: 'bull', symbol: 'Gold', assetClass: 'Metals', currentPrice: 1 };
    const t: Transaction = { id: 'm1', date: '2024-01-01', transactionType: 'Deposit', assetClass: 'Metals', walletId: 'w', assetId: 'bull', amount: 100, rate: 1, currency: 'USD' };
    const h = assetHoldings([t], [bullion])[0];
    expect(h.avgBuyPrice).toBe(0);
  });
});

// ── I4: income is profit, not invested capital ─────────────────────────────

describe('gainLossByClass', () => {
  it('shows staking rewards on a non-currency asset as profit, not invested capital', () => {
    const priced: AssetDef = { ...COIN, currentPrice: 10 };
    const txns = [
      txn('2024-01-01', 'Buy', 'walletA', 10, 10),
      txn('2024-02-01', 'Staking Reward', 'walletA', 2, 10),
    ];
    const holdings = assetHoldings(txns, [priced]);
    const crypto = gainLossByClass(holdings, txns, [priced]).find((g) => g.assetClass === 'Crypto')!;
    expect(crypto.currentValue).toBeCloseTo(120, 6);
    expect(crypto.costBasis).toBeCloseTo(100, 6);
    expect(crypto.gainLoss).toBeCloseTo(20, 6);
  });

  it('shows Interest and Dividend booked on a non-currency asset as profit too', () => {
    const bond: AssetDef = { id: 'bond', symbol: 'UA-BOND', assetClass: 'UA', currentPrice: 1000 };
    const mk = (id: string, transactionType: TransactionType, amount: number): Transaction =>
      ({ id, date: '2024-01-01', transactionType, assetClass: 'UA', walletId: 'w', assetId: 'bond', amount, rate: 1000, currency: 'UAH' });
    const txns = [mk('b1', 'Buy', 5), mk('b2', 'Interest', 1), mk('b3', 'Dividend', 1)];
    const ua = gainLossByClass(assetHoldings(txns, [bond]), txns, [bond]).find((g) => g.assetClass === 'UA')!;
    expect(ua.costBasis).toBeCloseTo(5000, 6);
    expect(ua.gainLoss).toBeCloseTo(2000, 6);
  });
});

// ── I2: debt per wallet, per currency ──────────────────────────────────────

describe('debtByCounterparty', () => {
  const WALLETS = [{ id: 'bob', name: 'Bob' }, { id: 'ann', name: 'Ann' }];
  let d = 0;
  function debt(walletId: string, transactionType: TransactionType, amount: number, rate: number, currency: Transaction['currency'], date = `2024-01-${String(++d).padStart(2, '0')}`): Transaction {
    return { id: `d${d}`, date, transactionType, assetClass: 'Debt', walletId, assetId: currency.toLowerCase(), amount, rate, currency };
  }

  it('converts each currency with its own latest rate, then sums per wallet', () => {
    const txns = [
      debt('bob', 'Deposit', 1000, 0.2, 'BRL'),
      debt('bob', 'Deposit', 100, 1, 'USD'), // last row for the wallet is USD @1 — must not reprice the BRL leg
    ];
    const [bob] = debtByCounterparty(txns, WALLETS);
    expect(bob.outstandingUSD).toBeCloseTo(1000 * 0.2 + 100, 6);
  });

  it('ignores a zero rate when picking the latest rate for a group', () => {
    const txns = [
      debt('bob', 'Deposit', 1000, 0.2, 'BRL'),
      debt('bob', 'Withdraw', 500, 0, 'BRL'), // rate never recorded
    ];
    const [bob] = debtByCounterparty(txns, WALLETS);
    expect(bob.outstandingUSD).toBeCloseTo(500 * 0.2, 6);
  });

  it('drops a currency group that nets to zero before converting', () => {
    const txns = [
      debt('ann', 'Deposit', 50, 1, 'USD'),
      debt('ann', 'Deposit', 0.1, 0.2, 'BRL'),
      debt('ann', 'Deposit', 0.2, 0.2, 'BRL'),
      debt('ann', 'Withdraw', 0.3, 0.18, 'BRL'), // float residue ~5e-17 BRL
    ];
    const [ann] = debtByCounterparty(txns, WALLETS);
    expect(ann.outstandingUSD).toBeCloseTo(50, 6);
  });

  it('omits a wallet whose debts are fully repaid in every currency', () => {
    const txns = [debt('ann', 'Deposit', 300, 0.2, 'BRL'), debt('ann', 'Withdraw', 300, 0.19, 'BRL')];
    expect(debtByCounterparty(txns, WALLETS)).toEqual([]);
  });
});

describe('dividendTotalsByAsset', () => {
  const div = (sourceAssetId: string | undefined, amount: number, rate: number, type = 'Dividend'): Transaction => ({
    id: `d${amount}-${rate}-${sourceAssetId ?? 'x'}`,
    date: '2026-01-01',
    transactionType: type as Transaction['transactionType'],
    assetClass: 'Stock',
    walletId: 'xp',
    assetId: 'brl',
    amount,
    rate,
    currency: 'BRL',
    sourceAssetId,
  });

  it('sums each paying asset’s payouts in USD', () => {
    const totals = dividendTotalsByAsset([div('cpts', 10, 0.2), div('cpts', 5, 0.2), div('prio', 100, 0.2)]);
    expect(totals.get('cpts')).toBeCloseTo(3);
    expect(totals.get('prio')).toBeCloseTo(20);
  });

  it('ignores non-Dividend rows and dividends with no paying asset', () => {
    // Older payouts were logged as plain Interest with a free-text note, so
    // there is no asset to attribute them to.
    const totals = dividendTotalsByAsset([div('cpts', 10, 0.2, 'Interest'), div(undefined, 10, 0.2), div('cpts', 10, 0.2)]);
    expect([...totals.entries()]).toEqual([['cpts', 2]]);
  });

  it('is empty, not undefined, for a portfolio that has never paid one', () => {
    expect(dividendTotalsByAsset([])).toEqual(new Map());
  });
});

describe('avgMonthlyDividendsByAsset', () => {
  const div = (sourceAssetId: string, date: string, usd: number): Transaction => ({
    id: `d-${sourceAssetId}-${date}`,
    date,
    transactionType: 'Dividend',
    assetClass: 'Stock',
    walletId: 'xp',
    assetId: 'brl',
    amount: usd,
    rate: 1,
    currency: 'USD',
    sourceAssetId,
  });

  it('divides by every month from the first payment, including months that paid nothing', () => {
    // Quarterly payer: Jan and Apr, looked at in Apr → 4 months (Jan..Apr).
    const avg = avgMonthlyDividendsByAsset([div('a', '2026-01-10', 20), div('a', '2026-04-10', 20)], '2026-04-20');
    expect(avg.get('a')).toBeCloseTo(10);
  });

  it('does not count the current month until it has paid', () => {
    // Paid Aug and Sep; it is the 5th of October and Oct has not paid yet.
    const txns = [div('a', '2026-08-12', 10), div('a', '2026-09-12', 10)];
    expect(avgMonthlyDividendsByAsset(txns, '2026-10-05').get('a')).toBeCloseTo(10);
    // Once October pays, it joins the span.
    expect(avgMonthlyDividendsByAsset([...txns, div('a', '2026-10-12', 10)], '2026-10-14').get('a')).toBeCloseTo(10);
  });

  it('keeps counting months after a payer stops', () => {
    // One cheque in January, looked at in June: Jan..May = 5 months.
    expect(avgMonthlyDividendsByAsset([div('a', '2026-01-10', 50)], '2026-06-01').get('a')).toBeCloseTo(10);
  });

  it('is a single month for a first payment this month, and spans year boundaries', () => {
    expect(avgMonthlyDividendsByAsset([div('a', '2026-10-02', 30)], '2026-10-14').get('a')).toBeCloseTo(30);
    expect(avgMonthlyDividendsByAsset([div('a', '2025-12-10', 30)], '2026-02-14').get('a')).toBeCloseTo(15);
  });
});

describe('Land: instalments are a purchase, not a loss', () => {
  const PLOT: AssetDef = { id: 'plot', symbol: 'MG-Caetanopolis', assetClass: 'Land' };
  // How AssetClassPage books an instalment: `amount` is the fraction of the
  // plot bought, `rate` is the WHOLE plot's USD value that day.
  const payment = (date: string, brl: number, plotUsd: number): Transaction => ({
    id: `p${date}`,
    date,
    transactionType: 'Deposit',
    assetClass: 'Land',
    walletId: 'brazil',
    assetId: 'plot',
    amount: brl / 95_000,
    rate: plotUsd,
    currency: 'BRL',
  });

  // R$20,000 + R$5,000 = R$25,000 of a R$95,000 plot, $4,000 + $1,000 paid.
  const payments = [payment('2025-01-07', 20_000, 19_000), payment('2025-02-04', 5_000, 19_000)];

  it('counts instalments toward cost basis instead of leaving avg buy price blank', () => {
    const [h] = assetHoldings(payments, [PLOT]);
    expect(h.quantity).toBeCloseTo(25_000 / 95_000);
    expect(h.avgBuyPrice).toBeCloseTo(19_000); // whole-plot USD price paid
    expect(h.costBasis).toBeCloseTo(5_000); // what actually left the bank
  });

  it('reports no P&L at all while the plot has no price — never a loss', () => {
    const holdings = assetHoldings(payments, [PLOT]);
    // The reported bug: every dollar paid in was counted as an inflow against
    // a $0 open value and surfaced as "Realized P&L -$4,454 · sold / withdrawn"
    // on a plot nobody had sold any part of.
    const pnl = classPnL('Land', holdings, payments, [PLOT]);
    expect(pnl.realizedGainLoss).toBe(0);
    expect(pnl.unrealizedGainLoss).toBe(0);
    expect(pnl.totalGainLoss).toBe(0);
  });

  it('values the share owned once a live BRL rate prices the plot', () => {
    // BRL stronger than at purchase: $0.21/BRL puts the whole plot at $19,950.
    const holdings = applyLandValuation(assetHoldings(payments, [PLOT]), landPlotValueUSD({ BRL: 0.21 }));
    const [h] = holdings;
    expect(h.currentPrice).toBeCloseTo(19_950);
    expect(h.currentValue).toBeCloseTo((25_000 / 95_000) * 19_950);
    expect(h.gainLoss).toBeCloseTo(250); // $5,250 now vs. $5,000 paid
    expect(h.hasPriceData).toBe(true);
  });

  it('surfaces that gain as unrealized, still with nothing realized', () => {
    const holdings = applyLandValuation(assetHoldings(payments, [PLOT]), landPlotValueUSD({ BRL: 0.21 }));
    const pnl = classPnL('Land', holdings, payments, [PLOT]);
    expect(pnl.unrealizedGainLoss).toBeCloseTo(250);
    expect(pnl.realizedGainLoss).toBeCloseTo(0);
  });

  it('leaves the plot unpriced rather than guessing when no FX rate has loaded', () => {
    expect(landPlotValueUSD({})).toBeNull();
    const holdings = assetHoldings(payments, [PLOT]);
    expect(applyLandValuation(holdings, landPlotValueUSD({}))).toEqual(holdings);
  });
});

describe('longestRecordingGap', () => {
  const d = (...dates: string[]) => dates.map((date) => ({ date }));

  it('finds a stretch of days nobody recorded', () => {
    // The real case: imported history ends 28 July, nothing until today.
    expect(longestRecordingGap(d('2026-07-27', '2026-07-28', '2026-10-02'))).toEqual({
      from: '2026-07-28',
      to: '2026-10-02',
      days: 66,
    });
  });

  it('ignores a day or two missing — that is a laptop that stayed shut', () => {
    expect(longestRecordingGap(d('2026-10-01', '2026-10-03', '2026-10-06'))).toBeNull();
  });

  it('reports the longest gap when there are several', () => {
    expect(longestRecordingGap(d('2026-01-01', '2026-02-01', '2026-02-20', '2026-06-01'))?.days).toBe(101);
  });

  it('has nothing to report for a continuous or trivial series', () => {
    expect(longestRecordingGap(d('2026-10-01', '2026-10-02'))).toBeNull();
    expect(longestRecordingGap(d('2026-10-01'))).toBeNull();
    expect(longestRecordingGap([])).toBeNull();
  });
});

describe('breakSeriesAtGaps', () => {
  it('inserts a blank point inside a long gap so the line breaks there', () => {
    const series = [
      { date: '2026-07-27', total: 100 },
      { date: '2026-07-28', total: 101 },
      { date: '2026-10-02', total: 200 },
    ];
    const out = breakSeriesAtGaps(series);
    expect(out).toHaveLength(4);
    // The marker carries only a date — the missing `total` is what makes
    // Recharts lift the pen instead of drawing straight across.
    // 33 days past 28 Jul — the middle of the 66-day hole.
    expect(out[2]).toEqual({ date: '2026-08-30' });
    expect(out.map((p) => p.date)).toEqual(['2026-07-27', '2026-07-28', '2026-08-30', '2026-10-02']);
  });

  it('leaves a continuous series untouched', () => {
    const series = [
      { date: '2026-10-01', total: 1 },
      { date: '2026-10-03', total: 2 },
    ];
    expect(breakSeriesAtGaps(series)).toEqual(series);
  });

  it('breaks every gap, not just the longest', () => {
    const out = breakSeriesAtGaps([
      { date: '2026-01-01', total: 1 },
      { date: '2026-02-01', total: 2 },
      { date: '2026-04-01', total: 3 },
    ]);
    expect(out.filter((p) => !('total' in p))).toHaveLength(2);
  });

  it('handles an empty or single-point series', () => {
    expect(breakSeriesAtGaps([])).toEqual([]);
    expect(breakSeriesAtGaps([{ date: '2026-10-02', total: 1 }])).toHaveLength(1);
  });
});

describe('distributionByInstrumentAndSector', () => {
  const hold = (assetId: string, currentValue: number) => ({ assetId, currentValue }) as never;
  const inst: Record<string, 'Stock' | 'FII' | 'Cash'> = { a: 'Stock', b: 'Stock', c: 'FII', d: 'Cash' };
  const sec: Record<string, string | undefined> = { a: 'Energy', b: 'Financials', c: 'Logistics', d: undefined };

  it('groups sectors under their instrument, largest instrument first', async () => {
    const { distributionByInstrumentAndSector } = await import('./portfolioSelectors');
    const r = distributionByInstrumentAndSector([hold('a', 30), hold('b', 20), hold('c', 40), hold('d', 10)], (id) => inst[id], (id) => sec[id]);
    expect(r.instruments.map((i) => [i.instrument, i.value])).toEqual([['Stock', 50], ['FII', 40], ['Cash', 10]]);
    expect(r.sectors.map((s) => `${s.instrument}/${s.sector}`)).toEqual(['Stock/Energy', 'Stock/Financials', 'FII/Logistics', 'Cash/Cash sweep']);
  });
  it('ignores empty holdings', async () => {
    const { distributionByInstrumentAndSector } = await import('./portfolioSelectors');
    expect(distributionByInstrumentAndSector([hold('a', 0)], (id) => inst[id], (id) => sec[id]).sectors).toEqual([]);
  });
});

// ── Running average cost (resets when a position closes) ──────────────────

describe('average cost is a running average, not a lifetime one', () => {
  // Shape of the real ETH history: bought high in 2021, closed out in 2024,
  // bought back in Aug 2026, nearly emptied, then bought ~$1,371 in Dec 2026
  // on Binance and moved to Rabby. The lifetime rule said $2,390 avg and
  // −$264 unrealized on a position that is up.
  const eth = [
    txn('2021-04-12', 'Deposit', 'next', 0.234, 3965),
    txn('2024-01-20', 'Buy', 'next', 0.5, 2480),
    txn('2024-02-20', 'Sell', 'next', 0.734, 2598),
    txn('2026-08-20', 'Buy', 'trust', 0.0909, 2351.49),
    txn('2026-08-21', 'Rebalance-Out', 'trust', 0.0909, 2429.04, 'mv-1'),
    txn('2026-08-21', 'Rebalance-In', 'rabby', 0.0909, 2429.04, 'mv-1'),
    txn('2026-08-22', 'Withdraw', 'rabby', 0.0402, 2509.64),
    txn('2026-08-28', 'Sell', 'rabby', 0.045, 2468),
    txn('2026-12-05', 'Buy', 'binance', 0.288, 1371.12),
    txn('2026-12-05', 'Rebalance-Out', 'binance', 0.288, 1371.12, 'mv-2'),
    txn('2026-12-05', 'Rebalance-In', 'rabby', 0.288, 1371.12, 'mv-2'),
  ];

  it('values what is held at what it cost, ignoring the closed 2021–2024 position', () => {
    const h = holding(eth);
    const left = 0.0909 - 0.0402 - 0.045;
    expect(h.quantity).toBeCloseTo(left + 0.288, 6);
    const expected = (left * 2351.49 + 0.288 * 1371.12) / (left + 0.288);
    expect(h.avgBuyPrice).toBeCloseTo(expected, 4);
    expect(h.avgBuyPrice).toBeLessThan(1400);
    // Priced at $1,495.91 the position is in profit, not −37%.
    const gain = h.quantity * 1495.91 - h.costBasis;
    expect(gain).toBeGreaterThan(0);
  });

  it('agrees with cryptoAvgCost, all wallets and one wallet', () => {
    expect(cryptoAvgCost(eth, 'coin')).toBeCloseTo(holding(eth).avgBuyPrice, 6);
    const rabby = eth.filter((t) => t.walletId === 'rabby');
    // Rabby only sees its Rebalance-Ins, which are its cost records.
    const left = 0.0909 - 0.0402 - 0.045;
    expect(cryptoAvgCost(rabby, 'coin')).toBeCloseTo((left * 2429.04 + 0.288 * 1371.12) / (left + 0.288), 4);
  });

  it('keeps the lifetime total paid for "invested in total"', () => {
    const r = costBasisAcquisitions(eth, 'Crypto');
    expect(r.costBasis).toBeCloseTo(0.234 * 3965 + 0.5 * 2480 + 0.0909 * 2351.49 + 0.288 * 1371.12, 4);
  });

  it('a sale or withdrawal does not move the average', () => {
    const txns = [txn('2026-01-01', 'Buy', 'w', 10, 5), txn('2026-01-02', 'Buy', 'w', 10, 15), txn('2026-01-03', 'Sell', 'w', 15, 99)];
    expect(holding(txns).avgBuyPrice).toBeCloseTo(10, 6);
  });

  it('a transfer between own wallets neither resets nor changes the average', () => {
    const txns = [
      txn('2026-01-01', 'Buy', 'a', 2, 100),
      txn('2026-01-02', 'Rebalance-Out', 'a', 2, 300, 'mv'),
      txn('2026-01-02', 'Rebalance-In', 'b', 2, 300, 'mv'),
    ];
    expect(holding(txns).avgBuyPrice).toBeCloseTo(100, 6);
  });

  it('a closed position reports the average it had when last open', () => {
    const txns = [txn('2026-01-01', 'Buy', 'w', 1, 50), txn('2026-01-02', 'Sell', 'w', 1, 60)];
    expect(costBasisAcquisitions(txns, 'Crypto').avgCost).toBeCloseTo(50, 6);
  });
});
