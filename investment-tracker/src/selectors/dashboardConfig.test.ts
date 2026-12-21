import { describe, it, expect } from 'vitest';
import { includedHoldings, sumIncluded } from './dashboardConfig';
import type { AssetHolding } from './portfolioSelectors';

const h = (assetId: string, assetClass: AssetHolding['assetClass'], currentValue: number) =>
  ({ assetId, symbol: assetId, assetClass, currentValue }) as AssetHolding;

const holdings = [h('usd', 'Cash', 100), h('gold', 'Metals', 50), h('btc', 'Crypto', 300), h('aapl', 'Stock', 200)];

describe('dashboardConfig', () => {
  it('uses class defaults with no overrides', () => {
    expect(sumIncluded(holdings, 'total', {})).toBe(650);
    expect(sumIncluded(holdings, 'stable', {})).toBe(150);
    expect(sumIncluded(holdings, 'investment', {})).toBe(500);
  });
  it('force-includes and force-excludes single assets', () => {
    const o = { stable: { aapl: true, gold: false } };
    expect(includedHoldings(holdings, 'stable', o).map((x) => x.assetId)).toEqual(['usd', 'aapl']);
    expect(sumIncluded(holdings, 'total', {})).toBe(650); // other cards unaffected
  });
});
