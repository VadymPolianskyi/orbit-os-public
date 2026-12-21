import { describe, it, expect } from 'vitest';
import {
  daysBetween, valuePortfolioOn, classFlows, calibrate, applyCalibration, toSnapshots,
  daysNeedingRebuild, isCurrentRebuildRow, MAX_TRUSTED_RATIO, sharedHistoryRebuilt,
} from './rebuildSnapshots';
import type { AssetDef, Snapshot, Transaction } from '../types';

const WALLETS = [{ id: 'w', name: 'XP' }];
const ASSETS: AssetDef[] = [
  { id: 'btc', symbol: 'BTC', assetClass: 'Crypto' },
  { id: 'prio', symbol: 'PRIO3', assetClass: 'Stock' },
  { id: 'xpbrl', symbol: 'BRL', assetClass: 'Stock' },
  { id: 'brl', symbol: 'BRL', assetClass: 'Cash' },
  { id: 'plot', symbol: 'MG', assetClass: 'Land' },
];

let seq = 0;
const txn = (date: string, assetId: string, assetClass: Transaction['assetClass'], amount: number, rate = 1, type: Transaction['transactionType'] = 'Buy'): Transaction =>
  ({ id: `t${seq++}`, date, transactionType: type, assetClass, walletId: 'w', assetId, amount, rate, currency: 'USD' });

describe('daysBetween', () => {
  it('returns the days strictly inside the gap', () => {
    expect(daysBetween('2026-07-28', '2026-08-01')).toEqual(['2026-07-29', '2026-07-30', '2026-07-31']);
  });
});

describe('valuePortfolioOn', () => {
  const pricing = { fx: { BRL: 0.2 }, market: { BTC: 65_000 } };

  it('values priced holdings from exact quantities, with mid-gap buys on their own day', () => {
    const txns = [txn('2026-07-01', 'btc', 'Crypto', 2, 50_000), txn('2026-08-05', 'btc', 'Crypto', 1, 60_000)];
    expect(valuePortfolioOn(txns, ASSETS, WALLETS, '2026-08-04', pricing).Crypto).toBeCloseTo(130_000);
    expect(valuePortfolioOn(txns, ASSETS, WALLETS, '2026-08-05', pricing).Crypto).toBeCloseTo(195_000);
  });

  it('values an unpriceable holding at cost, so buying B3 is value-neutral', () => {
    // R$1,000 of the XP wallet's BRL pays for PRIO3. Leaving PRIO3 out (as the
    // first version did) made the purchase read as a R$1,000 loss.
    const before = [txn('2026-07-01', 'xpbrl', 'Stock', 1000, 0.2, 'Deposit')];
    const after = [
      ...before,
      txn('2026-08-10', 'prio', 'Stock', 10, 20), // 10 shares at $20 = $200 = R$1,000
      txn('2026-08-10', 'xpbrl', 'Stock', 1000, 0.2, 'Sell'),
    ];
    const v0 = valuePortfolioOn(before, ASSETS, WALLETS, '2026-08-10', pricing).Stock!;
    const v1 = valuePortfolioOn(after, ASSETS, WALLETS, '2026-08-10', pricing).Stock!;
    expect(v1).toBeCloseTo(v0);
  });

  it('prices Land from the contract price at that day’s FX rate', () => {
    const land = [txn('2026-07-01', 'plot', 'Land', 0.25, 19_000, 'Deposit')];
    expect(valuePortfolioOn(land, ASSETS, WALLETS, '2026-08-10', pricing).Land).toBeCloseTo(0.25 * 95_000 * 0.2);
  });
});

describe('classFlows', () => {
  it('counts money crossing into a class after the boundary, in USD at the time', () => {
    const txns = [
      txn('2026-07-20', 'brl', 'Cash', 5000, 0.2, 'Deposit'), // before the boundary — not a flow
      txn('2026-08-14', 'brl', 'Cash', 6000, 0.19, 'Deposit'),
      txn('2026-09-01', 'brl', 'Cash', 1000, 0.19, 'Withdraw'),
    ];
    expect(classFlows(txns, '2026-07-28', '2026-08-13').Cash).toBeUndefined();
    expect(classFlows(txns, '2026-07-28', '2026-08-14').Cash).toBeCloseTo(1140);
    expect(classFlows(txns, '2026-07-28', '2026-09-30').Cash).toBeCloseTo(950);
  });

  it('nets a purchase settled inside the same class to zero', () => {
    const txns = [txn('2026-08-10', 'prio', 'Stock', 10, 20), txn('2026-08-10', 'xpbrl', 'Stock', 1000, 0.2, 'Sell')];
    expect(classFlows(txns, '2026-07-28', '2026-08-31').Stock).toBeCloseTo(0);
  });
});

describe('calibrate', () => {
  it('anchors a trusted class with an additive offset', () => {
    const { offset, carried } = calibrate({ Crypto: 1200 }, { Crypto: 1000 });
    expect(offset.Crypto).toBeCloseTo(200);
    expect(carried).toEqual({});
  });

  it('carries a class it can’t credibly price instead of trusting a 3.7x valuation', () => {
    const { offset, carried } = calibrate({ Crypto: 3871 }, { Crypto: 14_356 });
    expect(offset.Crypto).toBeUndefined();
    expect(carried.Crypto).toBe(3871);
    expect(14_356 / 3871).toBeGreaterThan(MAX_TRUSTED_RATIO);
  });

  it('never calibrates Debt, which is exact', () => {
    expect(calibrate({ Debt: 2500 }, { Debt: 1000 })).toEqual({ offset: {}, carried: {} });
  });
});

describe('applyCalibration — the reported bug', () => {
  it('shows a deposit made during the gap in a CARRIED class', () => {
    // Cash couldn't be priced credibly, so it's carried from the boundary. v1
    // pinned it to that total outright, and a R$6,000 deposit in August never
    // appeared on the chart at all.
    const cal = { offset: {}, carried: { Cash: 3246 } };
    const before = applyCalibration({}, {}, cal);
    const after = applyCalibration({}, { Cash: 1140 }, cal);
    expect(before.Cash).toBe(3246);
    expect(after.Cash).toBeCloseTo(4386);
  });

  it('adds a deposit at its own amount in a TRUSTED class, not a scaled one', () => {
    // v1 multiplied by the calibration factor, so with 1.38x every deposited
    // dollar showed as $1.38. An additive offset leaves the deposit exact.
    const cal = { offset: { Crypto: 1000 }, carried: {} };
    const before = applyCalibration({ Crypto: 4000 }, {}, cal).Crypto!;
    const after = applyCalibration({ Crypto: 6000 }, {}, cal).Crypto!; // $2,000 deposited
    expect(after - before).toBeCloseTo(2000);
  });

  it('keeps Debt exact', () => {
    expect(applyCalibration({ Debt: 2500 }, {}, { offset: {}, carried: {} }).Debt).toBe(2500);
  });
});

describe('toSnapshots / versioning', () => {
  it('marks rows estimated with a versioned id', () => {
    const [row] = toSnapshots('2026-08-10', { Stock: 1200 });
    expect(row).toMatchObject({ date: '2026-08-10', assetClass: 'Stock', totalValueUSD: 1200, estimated: true });
    expect(isCurrentRebuildRow(row)).toBe(true);
  });

  it('does not treat an older method’s rows as current', () => {
    const old: Snapshot = { id: 'rebuilt-2026-08-10-Stock', date: '2026-08-10', assetClass: 'Stock', totalValueUSD: 1, estimated: true };
    expect(isCurrentRebuildRow(old)).toBe(false);
  });
});

describe('daysNeedingRebuild', () => {
  const measured = (date: string): Snapshot => ({ id: date, date, assetClass: 'Stock', totalValueUSD: 100 });

  it('finds the longest measured gap', () => {
    const out = daysNeedingRebuild([measured('2026-07-28'), measured('2026-10-02')]);
    expect(out?.from).toBe('2026-07-28');
    expect(out?.days).toHaveLength(65);
  });

  it('is satisfied once every gap day has a current rebuilt row', () => {
    const filled = daysBetween('2026-07-28', '2026-10-02').flatMap((d) => toSnapshots(d, { Stock: 1 }));
    expect(daysNeedingRebuild([measured('2026-07-28'), measured('2026-10-02'), ...filled])).toBeNull();
  });

  it('asks again when the rows are from an older method', () => {
    const stale = daysBetween('2026-07-28', '2026-10-02').map((d) => ({
      id: `rebuilt-${d}-Stock`, date: d, assetClass: 'Stock' as const, totalValueUSD: 1, estimated: true,
    }));
    expect(daysNeedingRebuild([measured('2026-07-28'), measured('2026-10-02'), ...stale])).not.toBeNull();
  });

  it('ignores a gap of a few days', () => {
    expect(daysNeedingRebuild([measured('2026-10-01'), measured('2026-10-04')])).toBeNull();
  });
});

describe('sharedHistoryRebuilt', () => {
  const rows = (from: string, days: number, prefix = 'rebuilt-v2-'): Snapshot[] =>
    Array.from({ length: days }, (_, i) => {
      const date = new Date(Date.parse(from) + i * 86_400_000).toISOString().slice(0, 10);
      return { id: `${prefix}${date}-Cash`, date, assetClass: 'Cash', totalValueUSD: 100, estimated: true };
    });

  it('is true when most of the window already has current rebuilt rows', () => {
    expect(sharedHistoryRebuilt(rows('2025-12-16', 365), '2026-12-16', 365)).toBe(true);
  });
  it('is false for a short gap rebuild or an empty history', () => {
    expect(sharedHistoryRebuilt(rows('2026-08-01', 60), '2026-12-16', 365)).toBe(false);
    expect(sharedHistoryRebuilt([], '2026-12-16', 365)).toBe(false);
  });
  it('ignores older rebuild versions and measured rows', () => {
    expect(sharedHistoryRebuilt(rows('2025-12-16', 365, 'rebuilt-v1-'), '2026-12-16', 365)).toBe(false);
    const measured = rows('2025-12-16', 365).map((r) => ({ ...r, id: 'm-' + r.id, estimated: undefined }));
    expect(sharedHistoryRebuilt(measured, '2026-12-16', 365)).toBe(false);
  });
});
