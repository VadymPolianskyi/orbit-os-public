import { describe, it, expect } from 'vitest';
import { caloriesByDay } from './hubWeek';
import type { FoodEntry } from '../types';

const food = (date: string, calories: number): FoodEntry => ({ id: date + calories, date, meal: 'lunch', name: 'x', calories, protein: 0, carbs: 0, fat: 0 }) as FoodEntry;

describe('caloriesByDay — the hub week chart', () => {
  it('sums each of the 7 days ending today, oldest first, zero for days with nothing logged', () => {
    const r = caloriesByDay([food('2026-12-16', 500), food('2026-12-16', 250.4), food('2026-12-10', 1800), food('2026-12-09', 999), food('2026-12-17', 1)], '2026-12-16');
    expect(r.map((d) => d.date)).toEqual(['2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13', '2026-12-14', '2026-12-15', '2026-12-16']);
    expect(r[0].calories).toBe(1800);
    expect(r[6].calories).toBe(750);
    expect(r[3].calories).toBe(0);
  });

  it('crosses a month and year boundary', () => {
    expect(caloriesByDay([], '2027-01-02').map((d) => d.date)[0]).toBe('2026-12-27');
  });
});
