import { describe, it, expect } from 'vitest';
import { currencyExposure, type AssetHolding } from './portfolioSelectors';

function h(assetId: string, symbol: string, quantity: number, currentValue: number): AssetHolding {
  return {
    assetId, symbol, assetClass: 'Cash', quantity, currentValue,
    avgBuyPrice: 0, currentPrice: quantity ? currentValue / quantity : 0, costBasis: 0, gainLoss: 0, gainLossPct: 0, hasPriceData: true,
  };
}

describe('currencyExposure', () => {
  it('splits cash by currency, largest first, with native units and share', () => {
    const res = currencyExposure([h('usd', 'USD', 1000, 1000), h('brl', 'BRL', 16000, 3000), h('eur', 'EUR', 500, 540)]);
    expect(res.map((r) => r.currency)).toEqual(['BRL', 'USD', 'EUR']);
    expect(res[0]).toMatchObject({ quantity: 16000, value: 3000 });
    expect(res[0].share).toBeCloseTo(3000 / 4540);
    expect(res.reduce((s, r) => s + r.share, 0)).toBeCloseTo(1);
  });

  it('merges two asset definitions of the same currency', () => {
    const res = currencyExposure([h('brl1', 'BRL', 100, 20), h('brl2', 'BRL', 50, 10)]);
    expect(res).toHaveLength(1);
    expect(res[0]).toMatchObject({ currency: 'BRL', quantity: 150, value: 30, share: 1 });
  });

  it('drops negative and dust balances from the split', () => {
    const res = currencyExposure([h('usd', 'USD', 100, 100), h('uah', 'UAH', -2000, -48), h('chf', 'CHF', 0.001, 0.001)]);
    expect(res.map((r) => r.currency)).toEqual(['USD']);
    expect(res[0].share).toBe(1);
  });
});
