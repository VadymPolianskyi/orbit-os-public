import type { FitnessSummary } from '../types';
import { useSummaryBridge } from './useSummaryBridge';

const EMPTY: FitnessSummary = {
  loaded: false,
  todayCalories: 0,
  calorieGoal: 2000,
  latestWeight: undefined,
  workoutsThisWeek: 0,
  proteinToday: 0,
  week: [],
};

export const useFitnessBridge = () => useSummaryBridge<FitnessSummary>('fitness', 'orbit-fitness', EMPTY);
