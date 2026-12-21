import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { nanoid } from 'nanoid';
import { LEGACY_HABITS, LEGACY_LOGS } from '../data/legacyHabitsSeed';
import { format } from 'date-fns';
import type { Habit, HabitLogs, LogStatus } from '../types';

interface HabitState {
  habits: Habit[];
  logs: HabitLogs;

  addHabit: (data: { name: string; type: Habit['type']; emoji: string; color: string }) => string;
  updateHabit: (id: string, data: Partial<Omit<Habit, 'id' | 'created'>>) => void;
  deleteHabit: (id: string) => void;
  cycleLog: (date: string, habitId: string) => void; // null -> success -> fail -> null
  setLog: (date: string, habitId: string, status: LogStatus | null) => void; // set it outright; the same status again clears it
  linkHabitToGoal: (habitId: string, goalId: string | null) => void;
  unlinkFromGoal: (goalId: string) => void; // called by goalStore.deleteGoal
  relinkGoal: (fromGoalId: string, toGoalId: string) => void; // habits linked to one goal now link to another
}

import { HABIT_STORE_VERSION } from './habitStoreVersion';
export { HABIT_STORE_VERSION };

/**
 * Persist `migrate` hook. Identity for now (v1 is the only schema that has ever
 * shipped) — a future version bump adds its upgrade step here. Zustand only
 * calls this when the stored version differs from HABIT_STORE_VERSION.
 */
export function migrateHabitStore(persistedState: unknown, version: number): unknown {
  void version;
  return persistedState;
}

export const useHabitStore = create<HabitState>()(
  persist(
    (set, get) => ({
      habits: LEGACY_HABITS,
      logs: LEGACY_LOGS,

      addHabit: (data) => {
        const id = nanoid();
        set({ habits: [...get().habits, { id, created: format(new Date(), 'yyyy-MM-dd'), ...data }] });
        return id;
      },
      updateHabit: (id, data) => {
        set({ habits: get().habits.map((h) => (h.id === id ? { ...h, ...data } : h)) });
      },
      deleteHabit: (id) => {
        const logs = get().logs;
        const newLogs: HabitLogs = {};
        for (const [date, dayLog] of Object.entries(logs)) {
          const rest = { ...dayLog };
          delete rest[id];
          if (Object.keys(rest).length > 0) newLogs[date] = rest;
        }
        set({ habits: get().habits.filter((h) => h.id !== id), logs: newLogs });
      },
      cycleLog: (date, habitId) => {
        const logs = get().logs;
        const cur = logs[date]?.[habitId] ?? null;
        const next: LogStatus | null = cur === null ? 'success' : cur === 'success' ? 'fail' : null;
        const dayLog = { ...(logs[date] ?? {}) };
        if (next === null) delete dayLog[habitId];
        else dayLog[habitId] = next;
        const newLogs = { ...logs, [date]: dayLog };
        if (Object.keys(dayLog).length === 0) delete newLogs[date];
        set({ logs: newLogs });
      },
      setLog: (date, habitId, status) => {
        const logs = get().logs;
        const next = logs[date]?.[habitId] === status ? null : status; // tapping the active choice again un-marks it
        const dayLog = { ...(logs[date] ?? {}) };
        if (next === null) delete dayLog[habitId];
        else dayLog[habitId] = next;
        const newLogs = { ...logs, [date]: dayLog };
        if (Object.keys(dayLog).length === 0) delete newLogs[date];
        set({ logs: newLogs });
      },
      linkHabitToGoal: (habitId, goalId) => {
        set({ habits: get().habits.map((h) => (h.id === habitId ? { ...h, linkedGoalId: goalId ?? undefined } : h)) });
      },
      relinkGoal: (fromGoalId, toGoalId) => {
        set({ habits: get().habits.map((h) => (h.linkedGoalId === fromGoalId ? { ...h, linkedGoalId: toGoalId } : h)) });
      },
      unlinkFromGoal: (goalId) => {
        set({ habits: get().habits.map((h) => (h.linkedGoalId === goalId ? { ...h, linkedGoalId: undefined } : h)) });
      },
    }),
    { name: 'goals-habits', version: HABIT_STORE_VERSION, migrate: (state, version) => migrateHabitStore(state, version) as HabitState }
  )
);
