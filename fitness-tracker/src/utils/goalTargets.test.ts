import { describe, expect, it } from 'vitest';
import { goalAt } from './goalTargets';
import type { GoalTarget } from '../types';

const t = (id: string, date: string, calorieGoal?: number, proteinGoal?: number): GoalTarget => ({ id, date, calorieGoal, proteinGoal });

describe('goalAt', () => {
  it('falls back to the 2000 kcal default with no history', () => {
    expect(goalAt([], '2026-09-22')).toEqual({ calorieGoal: 2000 });
  });

  const history = [t('b', '2026-06-01', 2500, 160), t('a', '2026-01-01', 2200, 140), t('c', '2026-09-01', 2800)];

  it('picks the latest entry on or before the date, regardless of input order', () => {
    expect(goalAt(history, '2026-07-15')).toEqual({ calorieGoal: 2500, proteinGoal: 160 });
    expect(goalAt(history, '2026-09-22')).toEqual({ calorieGoal: 2800, proteinGoal: undefined });
  });

  it('is inclusive of the effective date', () => {
    expect(goalAt(history, '2026-06-01').calorieGoal).toBe(2500);
    expect(goalAt(history, '2026-05-31').calorieGoal).toBe(2200);
  });

  it('uses the earliest entry for days before any history', () => {
    expect(goalAt(history, '2025-12-31')).toEqual({ calorieGoal: 2200, proteinGoal: 140 });
  });

  it('an entry with only a protein goal still defaults the calories', () => {
    expect(goalAt([t('p', '2026-01-01', undefined, 150)], '2026-02-01')).toEqual({ calorieGoal: 2000, proteinGoal: 150 });
  });

  it('does not mutate the caller\'s array', () => {
    const copy = [...history];
    goalAt(history, '2026-07-15');
    expect(history).toEqual(copy);
  });
});
