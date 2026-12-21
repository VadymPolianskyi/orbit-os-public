import { describe, it, expect, beforeEach } from 'vitest';
import { readCachedPriceMap, readCachedPrices, writeCachedPrices, readUnlistedSymbols, markUnlistedSymbols } from './priceCache';

// Same in-memory stand-in the migration tests use — the default test
// environment is node, and this module only ever runs in a browser.
class MemoryStorage {
  store = new Map<string, string>();
  getItem(key: string) { return this.store.has(key) ? this.store.get(key)! : null; }
  setItem(key: string, value: string) { this.store.set(key, value); }
  removeItem(key: string) { this.store.delete(key); }
  clear() { this.store.clear(); }
}

let storage: MemoryStorage;
beforeEach(() => {
  storage = new MemoryStorage();
  (globalThis as unknown as { localStorage: MemoryStorage }).localStorage = storage;
});

const DAY = 24 * 60 * 60_000;

describe('priceCache', () => {
  it('round-trips prices per feed without mixing namespaces', () => {
    writeCachedPrices('stock', { CPTS11: 1.42 });
    writeCachedPrices('crypto', { BTC: 84_000 });

    expect(readCachedPriceMap('stock')).toEqual({ CPTS11: 1.42 });
    expect(readCachedPriceMap('crypto')).toEqual({ BTC: 84_000 });
    expect(readCachedPriceMap('metal')).toEqual({});
  });

  it('merges rather than replaces, so a partial refresh never erases a good price', () => {
    writeCachedPrices('stock', { CPTS11: 1.42, PRIO3: 12.27 });
    writeCachedPrices('stock', { CPTS11: 1.5 });

    expect(readCachedPriceMap('stock')).toEqual({ CPTS11: 1.5, PRIO3: 12.27 });
  });

  it('drops entries older than the max age instead of showing a months-old price', () => {
    const now = Date.now();
    writeCachedPrices('stock', { OLD3: 10 }, now - 100 * DAY);
    writeCachedPrices('stock', { NEW3: 20 }, now - 1 * DAY);

    expect(readCachedPriceMap('stock', now)).toEqual({ NEW3: 20 });
  });

  it('stamps each entry with when it was fetched', () => {
    const at = Date.now() - 5000;
    writeCachedPrices('stock', { CPTS11: 1.42 }, at);
    expect(readCachedPrices('stock')).toEqual({ CPTS11: { price: 1.42, at } });
  });

  it('ignores non-finite prices rather than persisting NaN into the table', () => {
    writeCachedPrices('stock', { GOOD3: 5, BAD3: Number.NaN, WORSE3: Number.POSITIVE_INFINITY });
    expect(readCachedPriceMap('stock')).toEqual({ GOOD3: 5 });
  });

  it('survives corrupted storage instead of throwing into a render', () => {
    storage.setItem('investment-price-cache', '{not json');
    expect(readCachedPriceMap('stock')).toEqual({});
    expect(() => writeCachedPrices('stock', { A3: 1 })).not.toThrow();
    expect(readCachedPriceMap('stock')).toEqual({ A3: 1 });
  });

  it('writes nothing at all when a whole refresh failed', () => {
    writeCachedPrices('stock', {});
    expect(storage.getItem('investment-price-cache')).toBeNull();
  });
});

describe('unlisted symbols', () => {
  it('remembers symbols with no listing and forgets them after the TTL', () => {
    const now = Date.now();
    markUnlistedSymbols('stock', ['TESOURO SELIC'], now - 8 * DAY);
    markUnlistedSymbols('stock', ['Kinea Atlas'], now - 1 * DAY);

    const unlisted = readUnlistedSymbols('stock', now);
    expect(unlisted.has('Kinea Atlas')).toBe(true);
    expect(unlisted.has('TESOURO SELIC')).toBe(false); // re-checked after a week
  });

  it('keeps feeds separate and accumulates across calls', () => {
    markUnlistedSymbols('stock', ['A3']);
    markUnlistedSymbols('stock', ['B3']);
    markUnlistedSymbols('crypto', ['XYZ']);

    expect([...readUnlistedSymbols('stock')].sort()).toEqual(['A3', 'B3']);
    expect([...readUnlistedSymbols('crypto')]).toEqual(['XYZ']);
  });

  it('is a no-op for an empty list and survives corrupted storage', () => {
    markUnlistedSymbols('stock', []);
    expect(localStorage.getItem('investment-price-unlisted-v2')).toBeNull();

    storage.setItem('investment-price-unlisted-v2', 'nonsense');
    expect(readUnlistedSymbols('stock')).toEqual(new Set());
    expect(() => markUnlistedSymbols('stock', ['A3'])).not.toThrow();
  });
});
