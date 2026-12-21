import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { nanoid } from './nanoid';
import type { FitnessPlan, Goal } from '../types';

interface GoalState {
  goals: Goal[];
  addGoal: (data: Omit<Goal, 'id'>) => void;
  updateGoal: (id: string, data: Partial<Omit<Goal, 'id'>>) => void;
  deleteGoal: (id: string) => void;
  /** The current diet/training plan (see FitnessPlan); undefined when none. */
  plan?: FitnessPlan;
  clearPlan: () => void;
}

/**
 * v0 → v1: repair directions that were never a user choice.
 *
 * Pre-v1, `GoalForm` derived `direction` from a hardcoded `DIRECTION_MAP` with no UI
 * to change it, and it mapped the body-measurement goals to `'max'`. Combined with
 * the old `evaluateGoal` (which returned a flat 100% whenever `current <= target`),
 * a target weight of 90 kg read "Achieved" at 88.9 kg — and a daily calorie target
 * read 100% before anything was eaten.
 *
 * A target weight/body-fat/waist is a value you converge on, not a ceiling, so those
 * become `'reach'`. `baseline` is deliberately left unset: the store can't see the
 * body log from here, so `Goals.tsx` infers it from the measurement in effect on the
 * goal's `startDate` instead.
 *
 * Intake/activity goals keep their direction — `'max'` for a calorie budget and
 * `'min'` for protein/workouts were already right, and under the rewritten
 * `evaluateGoal` a budget now scores as usage rather than a free 100%.
 */
const CONVERGENCE_TYPES = new Set<Goal['type']>(['weight_target', 'body_fat', 'waist_target']);

export function migrateGoalDirections(goals: Goal[]): Goal[] {
  return goals.map((g) =>
    CONVERGENCE_TYPES.has(g.type) && g.direction !== 'reach' ? { ...g, direction: 'reach' as const } : g
  );
}

export const useGoalStore = create<GoalState>()(
  persist(
    (set, get) => ({
      goals: [],
      addGoal: (data) => {
        set({ goals: [...get().goals, { id: nanoid(), ...data }] });
      },
      updateGoal: (id, data) => {
        set({ goals: get().goals.map((g) => (g.id === id ? { ...g, ...data } : g)) });
      },
      deleteGoal: (id) => {
        set({ goals: get().goals.filter((g) => g.id !== id) });
      },
      plan: undefined,
      clearPlan: () => set({ plan: undefined }),
    }),
    {
      name: 'fitness-goals',
      version: 1,
      migrate: (persisted) => {
        const state = persisted as GoalState;
        if (state?.goals) state.goals = migrateGoalDirections(state.goals);
        return state;
      },
    }
  )
);
