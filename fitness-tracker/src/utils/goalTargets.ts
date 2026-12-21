import type { GoalTarget } from '../types';

const DEFAULT_CALORIE_GOAL = 2000;

export interface EffectiveGoal {
  calorieGoal: number;
  proteinGoal?: number;
}

/**
 * The goal in effect on `date`: the latest entry with a `date` on or before
 * it, or — for a lookup earlier than the first-ever change — the earliest
 * known entry, so pre-history days still read as "whatever the goal was"
 * rather than silently falling back to the hardcoded default.
 */
export function goalAt(history: GoalTarget[], date: string): EffectiveGoal {
  if (history.length === 0) return { calorieGoal: DEFAULT_CALORIE_GOAL };
  const sorted = [...history].sort((a, b) => a.date.localeCompare(b.date));
  const applicable = [...sorted].reverse().find((g) => g.date <= date) ?? sorted[0];
  return {
    calorieGoal: applicable.calorieGoal ?? DEFAULT_CALORIE_GOAL,
    proteinGoal: applicable.proteinGoal,
  };
}
