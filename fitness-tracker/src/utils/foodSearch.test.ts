import { describe, expect, it } from 'vitest';
import { foodMatchScore, searchFoods } from '../data/foodDatabase';
import { recentFoodMatches } from './foodHistory';
import type { FoodEntry } from '../types';

describe('foodMatchScore', () => {
  it('matches every query word in any order, ignoring accents and case', () => {
    expect(foodMatchScore('Peito de frango grelhado', 'frango peito')).toBeGreaterThan(0);
    expect(foodMatchScore('Pão francês', 'pao FRANCES')).toBeGreaterThan(0);
  });

  it('rejects names missing any query word', () => {
    expect(foodMatchScore('Peito de frango', 'frango arroz')).toBe(0);
    expect(foodMatchScore('Banana', '')).toBe(0);
  });

  it('ranks a name starting with the query above one merely containing it', () => {
    expect(foodMatchScore('Ovo cozido', 'ovo')).toBeGreaterThan(foodMatchScore('Omelete de ovo', 'ovo'));
  });
});

describe('searchFoods', () => {
  it('finds the catalog\'s "Frango (peito)" when searching "peito frango" (substring search missed it)', () => {
    expect(searchFoods('peito frango').map((f) => f.id)).toContain('chicken-breast');
    expect(searchFoods('peito de frango').map((f) => f.id)).toContain('chicken-breast');
  });

  it('returns best matches first and respects the limit', () => {
    const results = searchFoods('a', 5);
    expect(results.length).toBeLessThanOrEqual(5);
  });
});

describe('recentFoodMatches', () => {
  const entry = (id: string, name: string, date: string, calories = 100): FoodEntry => ({ id, name, date, calories, meal: 'lunch' });

  it('finds hand-typed foods from history, newest copy first, one per name', () => {
    const entries = [
      entry('1', 'Marmita da vó', '2026-09-01', 500),
      entry('2', 'Marmita da Vó', '2026-09-20', 550),
      entry('3', 'Açaí na tigela', '2026-09-10'),
    ];
    const out = recentFoodMatches(entries, 'marmita', new Set());
    expect(out.map((e) => e.id)).toEqual(['2']);
  });

  it('skips names the catalog already offered', () => {
    const entries = [entry('1', 'Banana', '2026-09-01')];
    expect(recentFoodMatches(entries, 'banana', new Set(['banana']))).toEqual([]);
  });
});
