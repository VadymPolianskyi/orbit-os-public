import { useMemo } from 'react';
import { useFoodStore } from '../store/foodStore';
import { useBodyStore } from '../store/bodyStore';
import { useWorkoutStore } from '../store/workoutStore';
import { weekStart } from '../utils/dates';
import { useToday } from './useToday';
import { goalAt } from '../utils/goalTargets';
import { caloriesByDay } from '../utils/hubWeek';

export interface FitnessSummary {
  todayCalories: number;
  calorieGoal: number;
  latestWeight?: number;
  workoutsThisWeek: number;
  proteinToday: number;
  proteinGoal?: number;
  /** Calories per day, the 7 days ending today, oldest first. */
  week: { date: string; calories: number }[];
  loaded: boolean;
}

export function useFitnessSummary(): FitnessSummary {
  const foodEntries = useFoodStore((s) => s.entries);
  const goalTargets = useBodyStore((s) => s.goalTargets);
  const bodyEntries = useBodyStore((s) => s.entries);
  const sessions = useWorkoutStore((s) => s.sessions);

  const todayStr = useToday();

  // Memoized so FitnessBridge only re-posts to the hub when something changed.
  return useMemo(() => {
    const weekStartStr = weekStart();

    const todayEntries = foodEntries.filter((e) => e.date === todayStr);
    const todayCalories = todayEntries.reduce((sum, e) => sum + e.calories, 0);
    const proteinToday = Math.round(todayEntries.reduce((sum, e) => sum + (e.protein ?? 0), 0));
    const goal = goalAt(goalTargets, todayStr);

    const sorted = [...bodyEntries].filter((e) => e.weight != null).sort((a, b) => b.date.localeCompare(a.date));
    const latestWeight = sorted[0]?.weight;

    const workoutsThisWeek = sessions.filter((s) => s.date >= weekStartStr && s.date <= todayStr).length;

    return {
      todayCalories,
      calorieGoal: goal.calorieGoal,
      proteinToday,
      proteinGoal: goal.proteinGoal,
      week: caloriesByDay(foodEntries, todayStr),
      latestWeight,
      workoutsThisWeek,
      loaded: true,
    };
  }, [foodEntries, goalTargets, bodyEntries, sessions, todayStr]);
}
