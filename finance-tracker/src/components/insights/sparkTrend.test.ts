import { describe, it, expect } from 'vitest';
import { compactBRL, trendEnds } from './sparkTrend';

describe('sparkline trend', () => {
  it('fits a straight line', () => {
    expect(trendEnds([1, 2, 3, 4])).toEqual({ start: 1, end: 4 });
    expect(trendEnds([5, 5, 5])).toEqual({ start: 5, end: 5 });
    expect(trendEnds([7])).toBeNull();
  });
  it('labels bars compactly', () => {
    expect(compactBRL(1_035_712)).toBe('10k');
    expect(compactBRL(292_600)).toBe('2,9k');
    expect(compactBRL(55_555)).toBe('556');
    expect(compactBRL(0)).toBe('0');
  });
});
