import type { GoalsSummary } from '../types';
import { useSummaryBridge } from './useSummaryBridge';

const EMPTY: GoalsSummary = {
  loaded: false,
  totalGoals: 0,
  activeGoals: 0,
  completedGoals: 0,
  topGoal: null,
  totalHabits: 0,
  doneToday: 0,
  pendingToday: 0,
  bestCurrentStreak: null,
  topHabits: [],
};

// Goals has no backend — pure postMessage push, same pattern as
// useFitnessBridge/useInvestmentBridge. Replaces the old useHabitsData, which
// polled the legacy habit tracker's Express API directly.
export const useGoalsBridge = () => useSummaryBridge<GoalsSummary>('goals', 'orbit-goals', EMPTY);
