import { useMemo } from 'react';
import { format, subDays, startOfWeek, addDays, differenceInCalendarDays } from 'date-fns';
import { useWorkoutStore } from '../store/workoutStore';
import { ACTIVITY_TYPES } from '../components/workouts/activityMeta';
import type { ActivityType, WorkoutSession } from '../types';

export interface TrainingDay {
  date: string;          // YYYY-MM-DD
  sessions: WorkoutSession[];
  minutes: number;
  calories: number;
  types: ActivityType[];
  isRest: boolean;
  isFuture: boolean;
}

export interface TrainingWeek {
  weekStart: string;
  label: string;
  sessions: number;
  minutes: number;
  restDays: number;
  /** kcal burned per activity type — the stacked-bar series. */
  byType: Partial<Record<ActivityType, number>>;
  calories: number;
}

export interface TrainingStats {
  days: TrainingDay[];
  weeks: TrainingWeek[];
  totalSessions: number;
  totalMinutes: number;
  totalCalories: number;
  activeDays: number;
  restDays: number;
  /** Consecutive rest days ending today — 0 while a streak of training is live. */
  currentRestStreak: number;
  /** Longest run of consecutive training days in the window. */
  longestActiveStreak: number;
  avgSessionsPerWeek: number;
  /** Activity types actually present, so charts only render series that exist. */
  typesPresent: ActivityType[];
  estimatedCalories: number;
}

/**
 * Aggregates the workout log into day- and week-shaped series for the Progress
 * charts. `weeks` counts back from the current week so the last column is always
 * the week in progress.
 */
export function useTrainingStats(windowDays = 84): TrainingStats {
  const sessions = useWorkoutStore((s) => s.sessions);

  return useMemo(() => {
    const todayDate = new Date();
    const todayStr = format(todayDate, 'yyyy-MM-dd');

    const byDate = new Map<string, WorkoutSession[]>();
    for (const s of sessions) {
      const list = byDate.get(s.date);
      if (list) list.push(s);
      else byDate.set(s.date, [s]);
    }

    // The grid starts on a Monday so the calendar's rows line up as full weeks.
    const firstDay = startOfWeek(subDays(todayDate, windowDays - 1), { weekStartsOn: 1 });
    const totalCells = differenceInCalendarDays(todayDate, firstDay) + 1;

    const days: TrainingDay[] = [];
    for (let i = 0; i < totalCells; i++) {
      const d = addDays(firstDay, i);
      const date = format(d, 'yyyy-MM-dd');
      const daySessions = byDate.get(date) ?? [];
      days.push({
        date,
        sessions: daySessions,
        minutes: daySessions.reduce((sum, s) => sum + (s.durationMin || 0), 0),
        calories: daySessions.reduce((sum, s) => sum + (s.caloriesBurned || 0), 0),
        types: [...new Set(daySessions.map((s) => s.type))],
        isRest: daySessions.length === 0,
        isFuture: date > todayStr,
      });
    }

    // Weeks
    const weekMap = new Map<string, TrainingDay[]>();
    for (const day of days) {
      const ws = format(startOfWeek(new Date(day.date + 'T00:00:00'), { weekStartsOn: 1 }), 'yyyy-MM-dd');
      const list = weekMap.get(ws);
      if (list) list.push(day);
      else weekMap.set(ws, [day]);
    }

    const weeks: TrainingWeek[] = [...weekMap.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([weekStart, weekDays]) => {
        const byType: Partial<Record<ActivityType, number>> = {};
        let sessionCount = 0;
        let minutes = 0;
        for (const d of weekDays) {
          sessionCount += d.sessions.length;
          minutes += d.minutes;
          for (const s of d.sessions) {
            byType[s.type] = (byType[s.type] ?? 0) + (s.caloriesBurned || 0);
          }
        }
        return {
          weekStart,
          label: format(new Date(weekStart + 'T00:00:00'), 'MMM d'),
          sessions: sessionCount,
          minutes,
          restDays: weekDays.filter((d) => d.isRest && !d.isFuture).length,
          byType,
          calories: Object.values(byType).reduce((a, b) => a + b, 0),
        };
      });

    const past = days.filter((d) => !d.isFuture);
    const activeDays = past.filter((d) => !d.isRest).length;

    // Rest streak: walk backwards from today until a training day appears.
    let currentRestStreak = 0;
    for (let i = past.length - 1; i >= 0; i--) {
      if (past[i].isRest) currentRestStreak++;
      else break;
    }

    let longestActiveStreak = 0;
    let run = 0;
    for (const d of past) {
      if (!d.isRest) { run++; longestActiveStreak = Math.max(longestActiveStreak, run); }
      else run = 0;
    }

    const windowSessions = past.flatMap((d) => d.sessions);
    const typesPresent = ACTIVITY_TYPES.filter((t) => windowSessions.some((s) => s.type === t));

    return {
      days,
      weeks,
      totalSessions: windowSessions.length,
      totalMinutes: past.reduce((sum, d) => sum + d.minutes, 0),
      totalCalories: past.reduce((sum, d) => sum + d.calories, 0),
      activeDays,
      restDays: past.length - activeDays,
      currentRestStreak,
      longestActiveStreak,
      avgSessionsPerWeek: past.length > 0 ? (windowSessions.length / past.length) * 7 : 0,
      typesPresent,
      estimatedCalories: windowSessions
        .filter((s) => s.caloriesEstimated)
        .reduce((sum, s) => sum + (s.caloriesBurned || 0), 0),
    };
  }, [sessions, windowDays]);
}
