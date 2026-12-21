import { describe, expect, it } from 'vitest';
import { pct, sumMacros } from './macros';
import type { FoodEntry } from '../types';

const entry = (over: Partial<FoodEntry>): FoodEntry => ({ id: 'e', date: '2026-09-22', meal: 'lunch', name: 'x', calories: 0, ...over });

describe('sumMacros', () => {
  it('returns zeros for no entries', () => {
    expect(sumMacros([])).toEqual({ calories: 0, protein: 0, carbs: 0, fat: 0 });
  });

  it('sums, rounding calories to whole kcal and macros to one decimal', () => {
    const totals = sumMacros([
      entry({ calories: 100.4, protein: 10.04, carbs: 20.11, fat: 1.06 }),
      entry({ calories: 200.3, protein: 0.03, carbs: 0.02, fat: 0.01 }),
    ]);
    expect(totals).toEqual({ calories: 301, protein: 10.1, carbs: 20.1, fat: 1.1 });
  });

  it('treats missing macros as zero', () => {
    expect(sumMacros([entry({ calories: 50 }), entry({ calories: 50, protein: 5 })])).toEqual({ calories: 100, protein: 5, carbs: 0, fat: 0 });
  });
});

describe('pct', () => {
  it('is 0 when the total is 0', () => {
    expect(pct(10, 0)).toBe(0);
  });
  it('rounds and caps at 100', () => {
    expect(pct(1, 3)).toBe(33);
    expect(pct(2, 3)).toBe(67);
    expect(pct(150, 100)).toBe(100);
  });
});
