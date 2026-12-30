import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { nanoid } from 'nanoid';
import { costsOf } from '../utils/hobbyCosts';
import { adoptBills, stampBills, type BillRemoval, type FinanceBill } from '../utils/hobbyBills';
import { moveFields } from '../utils/hobbyPlan';
import type { Hobby, HobbyCost, HobbyLimits, HobbySession, HobbySlot, HobbyStage, HobbyWeights, PriorityFactor } from '../types';

export type HobbyData = Omit<Hobby, 'id' | 'createdAt'>;

interface HobbyState {
  hobbies: Hobby[];
  sessions: HobbySession[];
  limits: HobbyLimits;
  weights: HobbyWeights;
  /** Bills made from here whose cost is gone, until Finança confirms it removed them. */
  billRemovals: BillRemoval[];

  addHobby: (data: HobbyData) => string;
  updateHobby: (id: string, data: Partial<HobbyData>) => void;
  /** Removes it with its sessions, and with `alsoBills` its own bills in Finança. Returns what puts it all back (for Undo). */
  deleteHobby: (id: string, alsoBills?: boolean) => () => void;
  /** Returns what moves it back. */
  moveTo: (id: string, stage: HobbyStage, startsOn?: string) => () => void;
  /** Adds the slot, or replaces the one with its id. */
  saveSlots: (id: string, slots: HobbySlot[]) => void;
  removeSlot: (id: string, slotId: string) => void;
  /** Adds the cost, or replaces the one with its id; `dropBill`: the bill it had in Finança goes. */
  saveCost: (id: string, cost: HobbyCost, dropBill?: boolean) => void;
  /** With `alsoBill`, its own bill in Finança goes too; without, the bill stays there on its own. */
  removeCost: (id: string, costId: string, alsoBill: boolean) => void;
  /** Finança answered a change sent to it. */
  billDone: (billId: string, stamp: string, error?: string) => void;
  adoptBills: (bills: FinanceBill[]) => void;
  addBlocker: (id: string, title: string) => void;
  toggleBlocker: (id: string, blockerId: string) => void;
  logSession: (hobbyId: string, date: string, minutes?: number) => string;
  deleteSession: (sessionId: string) => void;
  setLimits: (limits: HobbyLimits) => void;
  setWeight: (factor: PriorityFactor, value: number) => void;
  unlinkFromGoal: (goalId: string) => void; // called by goalStore.deleteGoal
  relinkGoal: (fromGoalId: string, toGoalId: string) => void; // the goal became a sub-goal of another
}

let stamps = 0;
/** Tells apart the changes sent to Finança; later ones sort after earlier ones. */
const newStamp = () => `${new Date().toISOString()}#${++stamps}`;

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
      // Every change goes through stampBills, so a new price, name or day reaches Finança.
      const patch = (id: string, change: (h: Hobby) => Partial<Hobby>) =>
        set({ hobbies: get().hobbies.map((h) => (h.id === id ? stampBills(h, { ...h, ...change(h) }, newStamp()) : h)) });
      const ownBills = (costs: HobbyCost[]) => costs.filter((c) => c.bill?.own).map((c) => ({ id: c.bill!.id, stamp: newStamp() }));

      return {
        hobbies: [],
        sessions: [],
        limits: {},
        weights: DEFAULT_WEIGHTS,
        billRemovals: [],

        addHobby: (data) => {
          const id = nanoid();
          set({ hobbies: [...get().hobbies, stampBills(undefined, { ...data, id, createdAt: new Date().toISOString() }, newStamp())] });
          return id;
        },
        updateHobby: (id, data) => patch(id, () => data),
        deleteHobby: (id, alsoBills = false) => {
          const index = get().hobbies.findIndex((h) => h.id === id);
          const hobby = get().hobbies[index];
          const sessions = get().sessions.filter((s) => s.hobbyId === id);
          const removals = hobby && alsoBills ? ownBills(costsOf(hobby)) : [];
          set({
            hobbies: get().hobbies.filter((h) => h.id !== id),
            sessions: get().sessions.filter((s) => s.hobbyId !== id),
            billRemovals: [...get().billRemovals, ...removals],
          });
          return () => {
            if (!hobby || get().hobbies.some((h) => h.id === id)) return;
            const hobbies = [...get().hobbies];
            // With its bills removed, they are sent again: Finança makes them anew.
            hobbies.splice(index, 0, removals.length > 0 ? stampBills(undefined, hobby, newStamp()) : hobby);
            const back = new Set(removals.map((r) => r.id));
            set({ hobbies, sessions: [...get().sessions, ...sessions], billRemovals: get().billRemovals.filter((r) => !back.has(r.id)) });
          };
        },
        moveTo: (id, stage, startsOn) => {
          const h = get().hobbies.find((x) => x.id === id);
          if (!h) return () => {};
          const { status, later, startsOn: start } = h;
          patch(id, (x) => moveFields(x, stage, startsOn));
          return () => patch(id, () => ({ status, later, startsOn: start }));
        },
        saveSlots: (id, slots) =>
          patch(id, (h) => {
            const known = new Set(h.slots.map((s) => s.id));
            return { slots: [...h.slots.map((s) => slots.find((n) => n.id === s.id) ?? s), ...slots.filter((s) => !known.has(s.id))] };
          }),
        removeSlot: (id, slotId) => patch(id, (h) => ({ slots: h.slots.filter((s) => s.id !== slotId) })),
        saveCost: (id, cost, dropBill = false) => {
          const old = get().hobbies.find((h) => h.id === id)?.costs?.find((c) => c.id === cost.id);
          if (dropBill && old) set({ billRemovals: [...get().billRemovals, ...ownBills([old])] });
          patch(id, (h) => {
            const costs = costsOf(h);
            const known = costs.some((c) => c.id === cost.id);
            return { costs: known ? costs.map((c) => (c.id === cost.id ? cost : c)) : [...costs, cost], monthlyCost: undefined };
          });
        },
        removeCost: (id, costId, alsoBill) => {
          const h = get().hobbies.find((x) => x.id === id);
          if (!h) return;
          const removals = alsoBill ? ownBills(costsOf(h).filter((c) => c.id === costId)) : [];
          patch(id, () => ({ costs: costsOf(h).filter((c) => c.id !== costId), monthlyCost: undefined }));
          if (removals.length > 0) set({ billRemovals: [...get().billRemovals, ...removals] });
        },
        billDone: (billId, stamp, error) => {
          const isIt = (c: HobbyCost) => c.bill?.id === billId && c.bill.pending === stamp;
          if (get().billRemovals.some((r) => r.id === billId && r.stamp === stamp)) {
            set({ billRemovals: get().billRemovals.filter((r) => !(r.id === billId && r.stamp === stamp)) });
          }
          if (!get().hobbies.some((h) => h.costs?.some(isIt))) return; // changed again since: that change is still to come
          set({
            hobbies: get().hobbies.map((h) =>
              h.costs?.some(isIt) ? { ...h, costs: h.costs.map((c) => (isIt(c) ? { ...c, bill: { ...c.bill!, pending: undefined, error } } : c)) } : h
            ),
          });
        },
        adoptBills: (bills) => {
          const byId = new Map(bills.map((b) => [b.id, b]));
          const hobbies = get().hobbies.map((h) => adoptBills(h, byId));
          if (hobbies.some((h, i) => h !== get().hobbies[i])) set({ hobbies });
        },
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
