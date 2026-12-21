import { describe, expect, it } from 'vitest';
import { luminance, readableOn } from './color';

describe('luminance', () => {
  it('is 0 for black, 1 for white, and accepts short hex and a missing #', () => {
    expect(luminance('#000000')).toBe(0);
    expect(luminance('#ffffff')).toBeCloseTo(1);
    expect(luminance('fff')).toBeCloseTo(1);
    expect(luminance('#000')).toBe(0);
  });
  it('falls back to mid-grey for garbage', () => {
    expect(luminance('not a colour')).toBe(0.5);
    expect(luminance('')).toBe(0.5);
  });
});

describe('readableOn', () => {
  it('uses dark text on pale fills and white on dark ones', () => {
    expect(readableOn('#bfdbfe')).toBe('#0f172a'); // pale blue
    expect(readableOn('#fde68a')).toBe('#0f172a'); // pale yellow
    expect(readableOn('#22c55e')).toBe('#0f172a'); // green-500 is light enough for dark text
    expect(readableOn('#1e3a8a')).toBe('#ffffff'); // navy
    expect(readableOn('#8b5cf6')).toBe('#ffffff'); // violet-500
    expect(readableOn('#ef4444')).toBe('#ffffff'); // red-500
  });
});
