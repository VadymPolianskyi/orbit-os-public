import { useMemo } from 'react';
import { useFoodStore } from '../store/foodStore';
import { useBodyStore } from '../store/bodyStore';
import { useWorkoutStore } from '../store/workoutStore';
import { useGoalStore } from '../store/goalStore';
import { useHealthMetrics } from './useHealthMetrics';
import { useToday } from './useToday';
import { coachInsights, plateAdvice, type CoachFactsInput } from '../utils/plateAdvice';

/** Portion advice and findings for whoever's data is on screen. */
export function useCoach() {
  const entries = useFoodStore((s) => s.entries);
  const goalTargets = useBodyStore((s) => s.goalTargets);
  const profile = useBodyStore((s) => s.profile);
  const body = useBodyStore((s) => s.entries);
  const sessions = useWorkoutStore((s) => s.sessions);
  const goals = useGoalStore((s) => s.goals);
  const plan = useGoalStore((s) => s.plan);
  const { macroTargets, bmi } = useHealthMetrics();
  const today = useToday();
  const proteinTarget = macroTargets?.proteinG;
  const fatTarget = macroTargets?.fatG;
  const underweight = bmi !== undefined && bmi < 18.5;
  return useMemo(() => {
    const input: CoachFactsInput = { entries, goalTargets, proteinTarget, fatTarget, underweight, today, profile, body, sessions, goals, plan };
    const advice = plateAdvice(input);
    return { input, advice, insights: coachInsights(advice, input, sessions) };
  }, [entries, goalTargets, proteinTarget, fatTarget, underweight, today, profile, body, sessions, goals, plan]);
}
