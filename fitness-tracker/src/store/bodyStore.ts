import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { nanoid } from './nanoid';
import type { BodyEntry, Profile, GoalTarget } from '../types';
import { CLINIC_REPORT_ENTRIES, mergeReportEntries } from '../utils/anthropometry';

interface BodyState {
  entries: BodyEntry[];
  profile: Profile;
  goalTargets: GoalTarget[];
  addEntry: (data: Omit<BodyEntry, 'id'>) => void;
  updateEntry: (id: string, data: Partial<Omit<BodyEntry, 'id'>>) => void;
  deleteEntry: (id: string) => void;
  updateProfile: (data: Partial<Profile>) => void;
  setGoalTarget: (date: string, data: { calorieGoal?: number; proteinGoal?: number }) => void;
  deleteGoalTarget: (id: string) => void;
}

/**
 * v0 → v1: `Profile.calorieGoal`/`proteinGoal` used to be a single flat value,
 * overwritten every time the user changed it — so changing today's goal
 * silently rewrote what every past day was judged against. They're replaced by
 * `goalTargets`, a list of `{date, calorieGoal, proteinGoal}` entries; the
 * latest entry on-or-before a given day is the goal in effect that day (see
 * `src/utils/goalTargets.ts`). Existing users' current values are carried
 * forward as a single entry backdated to before any real tracking, so nothing
 * they've already logged reads differently after the upgrade.
 */
export function migrateBodyState(persisted: unknown): unknown {
  const state = persisted as { profile?: Profile & { calorieGoal?: number; proteinGoal?: number }; goalTargets?: GoalTarget[] } | null;
  if (!state) return state;
  if (!state.goalTargets) {
    const { calorieGoal, proteinGoal, ...restProfile } = state.profile ?? { height: 0 };
    const goalTargets: GoalTarget[] = [];
    if (calorieGoal != null || proteinGoal != null) {
      goalTargets.push({ id: nanoid(), date: '2000-01-01', calorieGoal, proteinGoal });
    }
    state.profile = restProfile;
    state.goalTargets = goalTargets;
  }
  return state;
}

/**
 * v1 → v2: BodyEntry gained thigh/arm circumference, body density and skinfolds. This step also
 * enters the two assessments from the clinic's anthropometric report (28/08 and 06/11/2026);
 * see `mergeReportEntries` for how an entry that already exists on one of those dates is treated.
 */
export function migrateBodyV2(persisted: unknown): unknown {
  const state = persisted as { entries?: BodyEntry[] } | null;
  if (!state) return state;
  state.entries = mergeReportEntries(state.entries ?? [], CLINIC_REPORT_ENTRIES, nanoid);
  return state;
}

export const useBodyStore = create<BodyState>()(
  persist(
    (set, get) => ({
      entries: [],
      profile: { height: 0 },
      goalTargets: [],
      addEntry: (data) => {
        set({ entries: [...get().entries, { id: nanoid(), ...data }] });
      },
      updateEntry: (id, data) => {
        set({ entries: get().entries.map((e) => (e.id === id ? { ...e, ...data } : e)) });
      },
      deleteEntry: (id) => {
        set({ entries: get().entries.filter((e) => e.id !== id) });
      },
      updateProfile: (data) => {
        set({ profile: { ...get().profile, ...data } });
      },
      setGoalTarget: (date, data) => {
        const existing = get().goalTargets.find((g) => g.date === date);
        if (existing) {
          set({ goalTargets: get().goalTargets.map((g) => (g.id === existing.id ? { ...g, ...data } : g)) });
        } else {
          set({ goalTargets: [...get().goalTargets, { id: nanoid(), date, ...data }] });
        }
      },
      deleteGoalTarget: (id) => {
        set({ goalTargets: get().goalTargets.filter((g) => g.id !== id) });
      },
    }),
    {
      name: 'fitness-body',
      version: 2,
      migrate: (persisted, version) => {
        const state = migrateBodyState(persisted);
        return version < 2 ? migrateBodyV2(state) : state;
      },
    }
  )
);
