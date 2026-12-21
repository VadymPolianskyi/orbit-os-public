import { describe, expect, it } from 'vitest';
import { CURATED_PROFILES } from './assetProfiles';
import { CURATED_PROFILES_PT } from './assetProfilesPt';

describe('CURATED_PROFILES_PT', () => {
  it('has a Portuguese description for every bundled profile, and no others', () => {
    expect(Object.keys(CURATED_PROFILES_PT).sort()).toEqual(Object.keys(CURATED_PROFILES).sort());
  });

  it('keeps every description non-empty and different from the English one', () => {
    for (const [symbol, pt] of Object.entries(CURATED_PROFILES_PT)) {
      expect(pt.trim().length, symbol).toBeGreaterThan(50);
      expect(pt, symbol).not.toBe(CURATED_PROFILES[symbol].en);
    }
  });
});
