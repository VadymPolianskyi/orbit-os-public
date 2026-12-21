import { describe, it, expect } from 'vitest';
import { cryptoCategoryOf, CRYPTO_CATEGORIES, CRYPTO_CATEGORY_COLORS } from './cryptoCategories';
import { COINGECKO } from '../hooks/useCryptoPrices';

describe('cryptoCategoryOf', () => {
  it('uses the table, an explicit sector first, and Other for the unknown', () => {
    expect(cryptoCategoryOf({ symbol: 'ARB' })).toBe('Layer 2');
    expect(cryptoCategoryOf({ symbol: 'ARB', sector: 'DeFi' })).toBe('DeFi');
    expect(cryptoCategoryOf({ symbol: 'NOPE' })).toBe('Other');
  });
  it('every coin the app can price has a real category, and every category a colour', () => {
    const uncategorised = Object.keys(COINGECKO).filter((s) => cryptoCategoryOf({ symbol: s }) === 'Other');
    // GRAM is deliberately left out: its ticker is ambiguous (see assetProfiles).
    expect(uncategorised.filter((s) => s !== 'GRAM')).toEqual([]);
    expect(CRYPTO_CATEGORIES.every((c) => CRYPTO_CATEGORY_COLORS[c])).toBe(true);
  });
});
