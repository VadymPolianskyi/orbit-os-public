import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { nanoid } from './nanoid';
import { estimateCalories } from '../utils/calorieEstimate';
import type { WorkoutSession } from '../types';

interface WorkoutState {
  sessions: WorkoutSession[];
  addSession: (data: Omit<WorkoutSession, 'id'>) => void;
  updateSession: (id: string, data: Partial<Omit<WorkoutSession, 'id'>>) => void;
  deleteSession: (id: string) => void;
}

// Muay Thai sessions logged before the activity type existed — they'd have landed
// on 'other'/'gym'/'hiit' with the discipline written into the name or note.
// Deliberately narrow: "thai box"/"boxe tailandês" are the same sport under other
// names, but bare "MT" or "boxing" are not matched, since both have common
// non-Muay-Thai readings and a false positive silently rewrites a real session.
const MUAY_THAI_RE = /muay\s*-?\s*thai|thai\s*-?\s*box|boxe\s*tailand/i;

export function looksLikeMuayThai(s: Pick<WorkoutSession, 'name' | 'note'>): boolean {
  return MUAY_THAI_RE.test(s.name ?? '') || MUAY_THAI_RE.test(s.note ?? '');
}

/**
 * v0 → v1: retype pre-existing Muay Thai sessions onto the new activity type and
 * fill in the calories the watch never recorded.
 *
 * Estimation runs off the sessions that already carry watch data, so it has to
 * happen after every retype — otherwise a Muay Thai session still typed 'gym'
 * would pollute the gym calibration it's about to be measured against.
 */
export function migrateMuayThai(sessions: WorkoutSession[]): WorkoutSession[] {
  const retyped = sessions.map((s) =>
    s.type !== 'muaythai' && looksLikeMuayThai(s) ? { ...s, type: 'muaythai' as const } : s
  );

  return retyped.map((s) => {
    if (s.type !== 'muaythai') return s;
    if (s.caloriesBurned && s.caloriesBurned > 0) return s;
    const { total } = estimateCalories('muaythai', s.durationMin, retyped);
    if (!total) return s;
    return { ...s, caloriesBurned: total, caloriesEstimated: true };
  });
}

export const useWorkoutStore = create<WorkoutState>()(
  persist(
    (set, get) => ({
      sessions: [],
      addSession: (data) => {
        set({ sessions: [...get().sessions, { id: nanoid(), ...data }] });
      },
      updateSession: (id, data) => {
        set({ sessions: get().sessions.map((s) => (s.id === id ? { ...s, ...data } : s)) });
      },
      deleteSession: (id) => {
        set({ sessions: get().sessions.filter((s) => s.id !== id) });
      },
    }),
    {
      name: 'fitness-workouts',
      version: 1,
      migrate: (persisted) => {
        const state = persisted as WorkoutState;
        if (state?.sessions) state.sessions = migrateMuayThai(state.sessions);
        return state;
      },
    }
  )
);
