import { useMemo } from 'react';
import { useHabitStore } from '../store/habitStore';
import { useRoadmapData } from './useRoadmapData';
import { useToday } from './useToday';
import { currentStreak, getLog } from '../utils/habitStats';

export interface GoalsSummary {
  loaded: boolean;
  totalGoals: number;
  activeGoals: number;
  completedGoals: number;
  topGoal: { id: string; title: string; progress: number; status: 'not-started' | 'in-progress' | 'completed' } | null;
  totalHabits: number;
  doneToday: number;
  pendingToday: number;
  bestCurrentStreak: { name: string; emoji: string; days: number } | null;
  topHabits: { id: string; name: string; emoji: string; type: 'do' | 'avoid'; streak: number; doneToday: boolean | null; linkedGoalId?: string }[];
}

export function useGoalsSummary(): GoalsSummary {
  const habits = useHabitStore((s) => s.habits);
  const logs = useHabitStore((s) => s.logs);
  const roadmap = useRoadmapData();
  const t = useToday();

  return useMemo(() => {
    const doneToday = habits.filter((h) => getLog(logs, t, h.id) === 'success').length;
    const pendingToday = habits.filter((h) => getLog(logs, t, h.id) === null).length;

    const topHabits = habits
      .map((h) => ({
        id: h.id,
        name: h.name,
        emoji: h.emoji,
        type: h.type,
        streak: currentStreak(logs, h.id),
        doneToday: getLog(logs, t, h.id) === null ? null : getLog(logs, t, h.id) === 'success',
        linkedGoalId: h.linkedGoalId,
      }))
      .sort((a, b) => b.streak - a.streak);

    const bestCurrentStreak =
      topHabits.length > 0 && topHabits[0].streak > 0
        ? { name: topHabits[0].name, emoji: topHabits[0].emoji, days: topHabits[0].streak }
        : null;

    const activeGoals = roadmap.filter((g) => g.status !== 'completed');
    const completedGoals = roadmap.filter((g) => g.status === 'completed');
    const topGoal = activeGoals[0]
      ? { id: activeGoals[0].id, title: activeGoals[0].title, progress: activeGoals[0].progress, status: activeGoals[0].status }
      : null;

    return {
      loaded: true,
      totalGoals: roadmap.length,
      activeGoals: activeGoals.length,
      completedGoals: completedGoals.length,
      topGoal,
      totalHabits: habits.length,
      doneToday,
      pendingToday,
      bestCurrentStreak,
      topHabits: topHabits.slice(0, 5),
    };
  }, [habits, logs, roadmap, t]);
}
