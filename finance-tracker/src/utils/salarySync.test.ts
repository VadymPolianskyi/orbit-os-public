import { describe, it, expect } from 'vitest';
import { salarySyncError } from './salarySync';

describe('salarySyncError (M9) — a receipt synced to Investment needs a real USD amount', () => {
  it('blocks sync when the USD amount is zero (e.g. the rate fetch failed)', () => {
    expect(salarySyncError(true, 0)).toMatch(/US\$/);
  });

  it.each([-5, Number.NaN, Number.POSITIVE_INFINITY])('blocks sync for %s', (usd) => {
    expect(salarySyncError(true, usd)).not.toBeNull();
  });

  it('allows a positive USD amount, and never blocks an unsynced receipt', () => {
    expect(salarySyncError(true, 1234.56)).toBeNull();
    expect(salarySyncError(false, 0)).toBeNull();
  });
});
