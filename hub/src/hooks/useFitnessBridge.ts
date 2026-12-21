import { useEffect, useState } from 'react';
import type { FitnessSummary } from '../types';
import { isTrustedOrigin } from '../utils/origin';

const EMPTY: FitnessSummary = {
  loaded: false,
  todayCalories: 0,
  calorieGoal: 2000,
  latestWeight: undefined,
  workoutsThisWeek: 0,
  proteinToday: 0,
  week: [],
};

export function useFitnessBridge() {
  const [summary, setSummary] = useState<FitnessSummary>(EMPTY);

  useEffect(() => {
    function onMessage(e: MessageEvent) {
      if (!isTrustedOrigin(e.origin)) return;
      if (!e.data || e.data.source !== 'orbit-fitness' || e.data.type !== 'summary') return;
      setSummary({ ...EMPTY, ...e.data.payload, loaded: true });
    }
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  return summary;
}
