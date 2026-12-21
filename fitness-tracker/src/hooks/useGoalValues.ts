import { useMemo } from 'react';
import { differenceInCalendarDays } from 'date-fns';
import { useFoodStore } from '../store/foodStore';
import { useBodyStore } from '../store/bodyStore';
import { useWorkoutStore } from '../store/workoutStore';
import { weekStart } from '../utils/dates';
import type { Goal, GoalType } from '../types';
import { useToday } from './useToday';

export interface GoalValue {
  value: number;
  /** False when nothing has ever been measured — distinct from a real zero. */
  hasData: boolean;
}

export type GoalValues = Record<GoalType, GoalValue>;

/** Body fields a `reach` goal can be anchored to, and how to read them. */
const BASELINE_FIELD: Partial<Record<GoalType, 'weight' | 'bodyFat' | 'waist'>> = {
  weight_target: 'weight',
  body_fat: 'bodyFat',
  waist_target: 'waist',
};

/** Newest non-null reading of a body field, or null when never recorded. */
function latest<T extends { date: string }>(entries: T[], pick: (e: T) => number | undefined): number | null {
  const withValue = entries.filter((e) => pick(e) != null).sort((a, b) => b.date.localeCompare(a.date));
  return withValue.length > 0 ? (pick(withValue[0]) as number) : null;
}

/**
 * Computes the live value behind every goal type in one pass, so `Goals.tsx`
 * doesn't call a hook per card. Derivation happens outside the Zustand selectors
 * (project rule: never filter/map inside one).
 */
/**
 * Fills in a `reach` goal's missing anchor from the body log, so goals created
 * before `baseline` existed still score from where the user started. Used by every
 * surface that renders goals, so Today and the Goals page can't disagree.
 */
export function resolveBaseline(
  goal: Goal,
  baselineAt: GoalValuesResult['baselineAt']
): Goal {
  if (goal.direction !== 'reach' || goal.baseline != null) return goal;
  return { ...goal, baseline: baselineAt(goal.type, goal.startDate) };
}

export interface GoalValuesResult {
  values: GoalValues;
  /**
   * The measurement in effect when a goal was created — used to anchor `reach`
   * goals that predate the stored `baseline` field, so they score from where the
   * user actually started instead of falling back to "closeness to target".
   * Picks the newest reading on or before `date`, else the oldest one after it.
   */
  baselineAt: (type: GoalType, date: string) => number | undefined;
}

export function useGoalValues(): GoalValuesResult {
  const foodEntries = useFoodStore((s) => s.entries);
  const bodyEntries = useBodyStore((s) => s.entries);
  const sessions = useWorkoutStore((s) => s.sessions);
  const todayStr = useToday();

  return useMemo(() => {
    const weekStartStr = weekStart();

    const todayFood = foodEntries.filter((e) => e.date === todayStr);
    const todayWorkouts = sessions.filter((s) => s.date === todayStr);
    const weekWorkouts = sessions.filter((s) => s.date >= weekStartStr && s.date <= todayStr);

    const sum = <T,>(arr: T[], pick: (x: T) => number | undefined) =>
      arr.reduce((acc, x) => acc + (pick(x) ?? 0), 0);

    // Rest days so far this week = elapsed days with no session logged. Counts the
    // week up to today only, so Monday never reports six rest days already banked.
    const trainedDates = new Set(weekWorkouts.map((s) => s.date));
    const elapsedDays =
      differenceInCalendarDays(
        new Date(todayStr + 'T00:00:00'),
        new Date(weekStartStr + 'T00:00:00')
      ) + 1;
    const restDaysThisWeek = elapsedDays - trainedDates.size;

    const weight = latest(bodyEntries, (e: { weight?: number }) => e.weight);
    const bodyFat = latest(bodyEntries, (e: { bodyFat?: number }) => e.bodyFat);
    const waist = latest(bodyEntries, (e: { waist?: number }) => e.waist);

    const r1 = (n: number) => Math.round(n * 10) / 10;

    const baselineAt = (type: GoalType, date: string): number | undefined => {
      const field = BASELINE_FIELD[type];
      if (!field) return undefined;
      const readings = bodyEntries
        .filter((e) => e[field] != null)
        .sort((a, b) => a.date.localeCompare(b.date));
      if (readings.length === 0) return undefined;
      const atOrBefore = readings.filter((e) => e.date <= date);
      const pick = atOrBefore.length > 0 ? atOrBefore[atOrBefore.length - 1] : readings[0];
      return pick[field] as number;
    };

    const values: GoalValues = {
      daily_calories: { value: Math.round(sum(todayFood, (e) => e.calories)), hasData: true },
      daily_protein: { value: r1(sum(todayFood, (e) => e.protein)), hasData: true },
      daily_carbs: { value: r1(sum(todayFood, (e) => e.carbs)), hasData: true },
      daily_fat: { value: r1(sum(todayFood, (e) => e.fat)), hasData: true },
      daily_calories_burned: { value: Math.round(sum(todayWorkouts, (s) => s.caloriesBurned)), hasData: true },
      daily_active_minutes: { value: Math.round(sum(todayWorkouts, (s) => s.durationMin)), hasData: true },

      weekly_workouts: { value: weekWorkouts.length, hasData: true },
      weekly_active_minutes: { value: Math.round(sum(weekWorkouts, (s) => s.durationMin)), hasData: true },
      weekly_calories_burned: { value: Math.round(sum(weekWorkouts, (s) => s.caloriesBurned)), hasData: true },
      weekly_rest_days: { value: Math.max(0, restDaysThisWeek), hasData: true },

      weight_target: { value: weight ?? 0, hasData: weight != null },
      body_fat: { value: bodyFat ?? 0, hasData: bodyFat != null },
      waist_target: { value: waist ?? 0, hasData: waist != null },
      total_workouts: { value: sessions.length, hasData: true },
    };

    return { values, baselineAt };
  }, [foodEntries, bodyEntries, sessions, todayStr]);
}
