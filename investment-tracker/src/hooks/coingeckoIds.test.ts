import { describe, it, expect } from 'vitest';
import { COINGECKO } from './useCryptoPrices';

// CoinGecko ids are not tickers: several tickers map to an unrelated coin under
// the obvious id. Each entry here was checked against the coin actually held.
describe('COINGECKO ids', () => {
  it('prices TON DOGS, not the unrelated "dogs" coin', () => {
    // 'dogs' quoted $44.68 on 2026-11-05 and turned ~4,800 DOGS of staking rewards into $216k.
    expect(COINGECKO.DOGS).toBe('dogs-2');
  });
});
