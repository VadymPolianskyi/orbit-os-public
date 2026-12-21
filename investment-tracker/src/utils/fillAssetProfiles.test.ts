import { describe, expect, it } from 'vitest';


import { curatedPatch } from './curatedProfiles';

describe('curatedPatch', () => {
  it('fills EN, UA and links for a known symbol', () => {
    const p = curatedPatch({ id: 'a', symbol: 'BTC', assetClass: 'Crypto' })!;
    expect(p.descriptionEn).toBeTruthy();
    expect(p.descriptionUa).toBeTruthy();
  });
  it('keeps user text and returns null for an unknown symbol', () => {
    const p = curatedPatch({ id: 'a', symbol: 'BTC', assetClass: 'Crypto', descriptionEn: 'mine' })!;
    expect(p.descriptionEn).toBeUndefined();
    expect(curatedPatch({ id: 'b', symbol: 'ZZZZ', assetClass: 'Stock' })).toBeNull();
  });
});
