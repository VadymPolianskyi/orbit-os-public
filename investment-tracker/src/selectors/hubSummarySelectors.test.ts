import { describe, it, expect } from 'vitest';
import { hubValuation, LIVE_MAX_AGE_MS, hubPortfolio } from './hubSummarySelectors';
import type { Snapshot } from '../types';

const stored = { totalValue: 58_887, topAssetClass: { assetClass: 'Crypto' as const, value: 58_764 } };
const live = { totalValue: 6_680, topAssetClass: { assetClass: 'Crypto' as const, value: 6_557 }, at: 1_000_000 };

describe('hubValuation', () => {
  it('falls back to the stored (cost-based) estimate when nothing live was ever published', () => {
    expect(hubValuation(stored, null, 1_000_000)).toEqual({ ...stored, valuation: 'stored' });
  });

  it('uses a fresh live total', () => {
    expect(hubValuation(stored, live, live.at + 60_000)).toMatchObject({ totalValue: 6_680, valuation: 'live' });
  });

  it('keeps a stale live total instead of reverting to cost — regression: tile jumped to 9x the real value', () => {
    const r = hubValuation(stored, live, live.at + LIVE_MAX_AGE_MS + 1);
    expect(r.totalValue).toBe(6_680);
    expect(r.topAssetClass).toEqual(live.topAssetClass);
    expect(r.valuation).toBe('last-live');
  });
});

describe('hasFetchedPrice', () => {
  it('is false for stablecoins (priced instantly at $1) and unsupported symbols, true for CoinGecko coins', async () => {
    const { hasFetchedPrice } = await import('../hooks/useCryptoPrices');
    expect(hasFetchedPrice('USDT')).toBe(false);
    expect(hasFetchedPrice('NOT_A_COIN')).toBe(false);
    expect(hasFetchedPrice('BTC')).toBe(true);
  });
});

describe('hubPortfolio — what the hub home page charts', () => {
  let n = 0;
  const snap = (date: string, assetClass: Snapshot['assetClass'], totalValueUSD: number): Snapshot => ({ id: `s${n++}`, date, assetClass, totalValueUSD });

  it('allocation is the latest day, largest first, without Debt or empty classes', () => {
    const p = hubPortfolio(
      [snap('2026-12-01', 'Crypto', 999), snap('2026-12-10', 'Stock', 300), snap('2026-12-10', 'Crypto', 500), snap('2026-12-10', 'Debt', 50), snap('2026-12-10', 'Cash', 0)],
      '2026-12-16'
    );
    expect(p.allocation).toEqual([
      { assetClass: 'Crypto', value: 500 },
      { assetClass: 'Stock', value: 300 },
    ]);
  });

  it('history takes each month’s last snapshot day, over the last 12 months, skipping empty months', () => {
    const p = hubPortfolio(
      [
        snap('2025-12-31', 'Stock', 1), // 13 months back: out
        snap('2026-01-05', 'Stock', 100),
        snap('2026-01-31', 'Stock', 120),
        snap('2026-01-31', 'Crypto', 30),
        snap('2026-01-31', 'Debt', 1000),
        snap('2026-03-15', 'Stock', 200),
        snap('2026-12-16', 'Stock', 400),
      ],
      '2026-12-16'
    );
    expect(p.history).toEqual([
      { month: '2026-01', value: 150 },
      { month: '2026-03', value: 200 },
      { month: '2026-12', value: 400 },
    ]);
  });

  it('is empty with no snapshots', () => {
    expect(hubPortfolio([], '2026-12-16')).toEqual({ allocation: [], history: [] });
  });
});
