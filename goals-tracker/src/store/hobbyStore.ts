import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { nanoid } from 'nanoid';
import type { Hobby, HobbyLimits, HobbySession, HobbyStatus, HobbyWeights, PriorityFactor } from '../types';

export type HobbyData = Omit<Hobby, 'id' | 'createdAt'>;

interface HobbyState {
  hobbies: Hobby[];
  sessions: HobbySession[];
  limits: HobbyLimits;
  weights: HobbyWeights;

  addHobby: (data: HobbyData) => string;
  updateHobby: (id: string, data: Partial<HobbyData>) => void;
  /** Removes it with its sessions. Returns what puts both back (for Undo). */
  deleteHobby: (id: string) => () => void;
  setStatus: (id: string, status: HobbyStatus) => void;
  addBlocker: (id: string, title: string) => void;
  toggleBlocker: (id: string, blockerId: string) => void;
  logSession: (hobbyId: string, date: string, minutes?: number) => string;
  deleteSession: (sessionId: string) => void;
  setLimits: (limits: HobbyLimits) => void;
  setWeight: (factor: PriorityFactor, value: number) => void;
  unlinkFromGoal: (goalId: string) => void; // called by goalStore.deleteGoal
  relinkGoal: (fromGoalId: string, toGoalId: string) => void; // the goal became a sub-goal of another
}

/** Current `goals-hobbies` persist schema version; bump alongside a real step in `migrateHobbyStore`. */
export const HOBBY_STORE_VERSION = 1;

export function migrateHobbyStore(persistedState: unknown, version: number): unknown {
  void version;
  return persistedState;
}

export const DEFAULT_WEIGHTS: HobbyWeights = { wish: 3, health: 2, together: 2, ease: 1, cheap: 1, ready: 1 };

export const useHobbyStore = create<HobbyState>()(
  persist(
    (set, get) => {
      const patch = (id: string, change: (h: Hobby) => Partial<Hobby>) =>
        set({ hobbies: get().hobbies.map((h) => (h.id === id ? { ...h, ...change(h) } : h)) });

      return {
        hobbies: [],
        sessions: [],
        limits: {},
        weights: DEFAULT_WEIGHTS,

        addHobby: (data) => {
          const id = nanoid();
          set({ hobbies: [...get().hobbies, { ...data, id, createdAt: new Date().toISOString() }] });
          return id;
        },
        updateHobby: (id, data) => patch(id, () => data),
        deleteHobby: (id) => {
          const index = get().hobbies.findIndex((h) => h.id === id);
          const hobby = get().hobbies[index];
          const sessions = get().sessions.filter((s) => s.hobbyId === id);
          set({ hobbies: get().hobbies.filter((h) => h.id !== id), sessions: get().sessions.filter((s) => s.hobbyId !== id) });
          return () => {
            if (!hobby || get().hobbies.some((h) => h.id === id)) return;
            const hobbies = [...get().hobbies];
            hobbies.splice(index, 0, hobby);
            set({ hobbies, sessions: [...get().sessions, ...sessions] });
          };
        },
        setStatus: (id, status) => patch(id, () => ({ status })),
        addBlocker: (id, title) => patch(id, (h) => ({ blockers: [...h.blockers, { id: nanoid(), title, done: false }] })),
        toggleBlocker: (id, blockerId) =>
          patch(id, (h) => ({ blockers: h.blockers.map((b) => (b.id === blockerId ? { ...b, done: !b.done } : b)) })),
        logSession: (hobbyId, date, minutes) => {
          const id = nanoid();
          set({ sessions: [...get().sessions, { id, hobbyId, date, minutes }] });
          return id;
        },
        deleteSession: (sessionId) => set({ sessions: get().sessions.filter((s) => s.id !== sessionId) }),
        setLimits: (limits) => set({ limits }),
        setWeight: (factor, value) => set({ weights: { ...get().weights, [factor]: value } }),
        unlinkFromGoal: (goalId) =>
          set({ hobbies: get().hobbies.map((h) => (h.linkedGoalId === goalId ? { ...h, linkedGoalId: undefined } : h)) }),
        relinkGoal: (fromGoalId, toGoalId) =>
          set({ hobbies: get().hobbies.map((h) => (h.linkedGoalId === fromGoalId ? { ...h, linkedGoalId: toGoalId } : h)) }),
      };
    },
    { name: 'goals-hobbies', version: HOBBY_STORE_VERSION, migrate: (state, version) => migrateHobbyStore(state, version) as HobbyState }
  )
);
