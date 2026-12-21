import { useEffect, useState } from 'react';
import type { GoalsSummary } from '../types';
import { isTrustedOrigin } from '../utils/origin';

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
export function useGoalsBridge() {
  const [summary, setSummary] = useState<GoalsSummary>(EMPTY);

  useEffect(() => {
    function onMessage(e: MessageEvent) {
      if (!isTrustedOrigin(e.origin)) return;
      if (!e.data || e.data.source !== 'orbit-goals' || e.data.type !== 'summary') return;
      setSummary({ ...EMPTY, ...e.data.payload, loaded: true });
    }
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  return summary;
}
