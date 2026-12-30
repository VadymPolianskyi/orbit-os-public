import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { nanoid } from 'nanoid';
import { useHabitStore } from './habitStore';
import { useHobbyStore } from './hobbyStore';
import { removeAttachmentFile } from '../utils/attachmentStorage';
import { descendantSubGoalIds } from '../utils/roadmapTree';
import { adoptLegacyPlacedGoals } from '../utils/paths';
import type { Goal, GoalPath, SubGoal, Task, TimeEntry, Status, Attachment } from '../types';

/** Fields a goal can be created with — everything except what the store assigns itself. */
export type NewGoalData = Pick<Goal, 'title'> &
  Partial<Pick<Goal, 'description' | 'targetDate' | 'color' | 'icon' | 'tags' | 'importance' | 'statusOverride' | 'dependsOn'>>;

export type NewSubGoalData = Pick<SubGoal, 'title'> &
  Partial<Omit<SubGoal, 'id' | 'goalId' | 'createdAt' | 'order' | 'title'>>;

interface GoalState {
  paths: GoalPath[];
  goals: Goal[];
  subGoals: SubGoal[];
  tasks: Task[];
  timeEntries: TimeEntry[];

  addPath: (data: { name: string; icon?: string }) => string;
  updatePath: (id: string, data: Partial<Pick<GoalPath, 'name' | 'icon'>>) => void;
  deletePath: (id: string) => void; // its goals aren't deleted — they go back to "unplaced"

  addGoal: (data: NewGoalData) => string;
  updateGoal: (id: string, data: Partial<Omit<Goal, 'id' | 'createdAt'>>) => void;
  deleteGoal: (id: string) => void;
  /**
   * Turns a goal into a sub-goal of another goal (`target.goalId`), or of one of that goal's sub-goals
   * (`target.subGoalId`). Its sub-goals, tasks and logged time come with it. What a sub-goal can't hold is
   * dropped: its place on a path, its dependencies on other goals, its attached files. Returns false (and
   * changes nothing) when the move isn't possible — into itself, or an unknown / mismatched target.
   */
  convertGoalToSubGoal: (goalId: string, target: { goalId: string; subGoalId?: string }) => boolean;
  reorderGoals: (orderedIds: string[]) => void;
  setPathOffsets: (offsets: Map<string, Goal['pathOffset']>) => void; // several goals at once (tidy up, and its undo)
  setGoalStatusOverride: (id: string, status: Status | null) => void;
  placeOnPath: (id: string, pathId: string) => void; // puts it last on that path (moving it if it was on another)
  removeFromPath: (id: string) => void; // clears pathId + priority, sending it back to "unplaced"
  addAttachment: (goalId: string, attachment: Attachment) => void;
  removeAttachment: (goalId: string, attachmentId: string) => void;
  /** The attachment's file is on the server now. False when the attachment is gone. */
  setAttachmentFileId: (goalId: string, attachmentId: string, fileId: string) => boolean;

  // `data.parentId` nests it under another sub-goal of the same goal; omit it for a direct child.
  addSubGoal: (goalId: string, data: NewSubGoalData) => string;
  updateSubGoal: (id: string, data: Partial<Omit<SubGoal, 'id' | 'goalId' | 'parentId' | 'createdAt'>>) => void;
  deleteSubGoal: (id: string) => void; // cascades to every nested sub-goal and all their tasks
  reorderSubGoals: (orderedIds: string[]) => void; // renumbers just these siblings
  setFlowOffsets: (offsets: Map<string, SubGoal['flowOffset']>) => void; // several sub-goals at once (tidy up, and its undo)

  addTask: (subGoalId: string, data: { title: string; dueDate?: string; note?: string }) => void;
  updateTask: (id: string, data: Partial<Omit<Task, 'id' | 'subGoalId' | 'createdAt'>>) => void;
  cycleTaskStatus: (id: string) => void; // not-started -> in-progress -> completed -> not-started
  deleteTask: (id: string) => void; // also drops the time logged on it

  addTimeEntry: (data: { kind: TimeEntry['kind']; targetId: string; date: string; minutes: number; note?: string }) => void;
  deleteTimeEntry: (id: string) => void;
}

/** Current `goals-roadmap` persist schema version — bump alongside a real step in `migrateGoalStore`. */
export const GOAL_STORE_VERSION = 2;

/**
 * Persist `migrate` hook. Zustand only calls it when the stored version differs
 * from GOAL_STORE_VERSION.
 * v1 → v2: roadmap paths. Goals that were already on the (then single) roadmap
 * move onto an explicit "Main" path.
 */
export function migrateGoalStore(persistedState: unknown, version: number): unknown {
  if (version >= 2 || typeof persistedState !== 'object' || persistedState === null) return persistedState;
  const state = persistedState as Partial<Pick<GoalState, 'goals' | 'paths'>>;
  const adopted = adoptLegacyPlacedGoals(state.goals ?? [], state.paths ?? []);
  return { ...state, goals: adopted.goals, paths: adopted.paths };
}

/** Time entries left after removing the given sub-goals and every task that sits in one of `subGoalIds`. */
function dropEntries(entries: TimeEntry[], tasks: Task[], subGoalIds: string[], removedTargets: string[]): TimeEntry[] {
  const subs = new Set(subGoalIds);
  const gone = new Set([...removedTargets, ...tasks.filter((t) => subs.has(t.subGoalId)).map((t) => t.id)]);
  return entries.filter((e) => !gone.has(e.targetId));
}

export const useGoalStore = create<GoalState>()(
  persist(
    (set, get) => ({
      paths: [],
      goals: [],
      subGoals: [],
      tasks: [],
      timeEntries: [],

      addPath: (data) => {
        const id = nanoid();
        const order = get().paths.reduce((m, p) => Math.max(m, p.order), -1) + 1;
        set({ paths: [...get().paths, { id, order, createdAt: new Date().toISOString(), ...data }] });
        return id;
      },
      updatePath: (id, data) => {
        set({ paths: get().paths.map((p) => (p.id === id ? { ...p, ...data } : p)) });
      },
      deletePath: (id) => {
        set({
          paths: get().paths.filter((p) => p.id !== id),
          goals: get().goals.map((g) => (g.pathId === id ? { ...g, pathId: undefined, priority: undefined } : g)),
        });
      },

      addGoal: (data) => {
        // New goals start unplaced (no path) — the user sees them in the
        // "Unplaced goals" list first and explicitly adds them to a path
        // (placeOnPath) once they're ready to prioritize.
        const id = nanoid();
        set({ goals: [...get().goals, { id, createdAt: new Date().toISOString(), ...data }] });
        return id;
      },
      updateGoal: (id, data) => {
        set({ goals: get().goals.map((g) => (g.id === id ? { ...g, ...data } : g)) });
      },
      deleteGoal: (id) => {
        const goal = get().goals.find((g) => g.id === id);
        const subIds = get().subGoals.filter((sg) => sg.goalId === id).map((sg) => sg.id);
        set({
          // Other goals that waited on this one stop waiting — a dangling id would just be noise.
          goals: get()
            .goals.filter((g) => g.id !== id)
            .map((g) => {
              if (!g.dependsOn?.includes(id)) return g;
              const rest = g.dependsOn.filter((d) => d !== id);
              return { ...g, dependsOn: rest.length > 0 ? rest : undefined };
            }),
          subGoals: get().subGoals.filter((sg) => sg.goalId !== id),
          tasks: get().tasks.filter((t) => !subIds.includes(t.subGoalId)),
          timeEntries: dropEntries(get().timeEntries, get().tasks, subIds, subIds),
        });
        useHabitStore.getState().unlinkFromGoal(id);
        useHobbyStore.getState().unlinkFromGoal(id);
        goal?.attachments?.filter((a) => a.kind === 'file').forEach((a) => void removeAttachmentFile(a));
      },
      reorderGoals: (orderedIds) => {
        // Only re-number the goals being reordered (the placed ones) — every
        // other goal, unplaced ones included, must stay untouched.
        const newPriority = new Map(orderedIds.map((id, i) => [id, i]));
        set({
          goals: get().goals.map((g) => (newPriority.has(g.id) ? { ...g, priority: newPriority.get(g.id) } : g)),
        });
      },
      convertGoalToSubGoal: (goalId, target) => {
        const { goals, subGoals } = get();
        const goal = goals.find((g) => g.id === goalId);
        if (!goal || target.goalId === goalId || !goals.some((g) => g.id === target.goalId)) return false;
        if (target.subGoalId && !subGoals.some((sg) => sg.id === target.subGoalId && sg.goalId === target.goalId)) return false;

        const order =
          subGoals.filter((sg) => sg.goalId === target.goalId && sg.parentId === target.subGoalId).reduce((m, sg) => Math.max(m, sg.order), -1) + 1;
        // The goal keeps its id as a sub-goal, so its own top-level sub-goals simply point their parentId at it.
        const moved: SubGoal = {
          id: goal.id,
          goalId: target.goalId,
          parentId: target.subGoalId,
          order,
          title: goal.title,
          description: goal.description,
          tags: goal.tags,
          importance: goal.importance,
          statusOverride: goal.statusOverride,
          targetDate: goal.targetDate,
          icon: goal.icon,
          color: goal.color,
          createdAt: goal.createdAt,
        };
        set({
          goals: goals
            .filter((g) => g.id !== goalId)
            .map((g) => {
              if (!g.dependsOn?.includes(goalId)) return g; // anything that waited on this goal stops waiting
              const rest = g.dependsOn.filter((d) => d !== goalId);
              return { ...g, dependsOn: rest.length > 0 ? rest : undefined };
            }),
          subGoals: [
            ...subGoals.map((sg) => (sg.goalId === goalId ? { ...sg, goalId: target.goalId, parentId: sg.parentId ?? goalId } : sg)),
            moved,
          ],
        });
        useHabitStore.getState().relinkGoal(goalId, target.goalId);
        useHobbyStore.getState().relinkGoal(goalId, target.goalId);
        goal.attachments?.filter((a) => a.kind === 'file').forEach((a) => void removeAttachmentFile(a));
        return true;
      },
      setPathOffsets: (offsets) => {
        set({ goals: get().goals.map((g) => (offsets.has(g.id) ? { ...g, pathOffset: offsets.get(g.id) } : g)) });
      },
      setGoalStatusOverride: (id, status) => {
        set({
          goals: get().goals.map((g) => (g.id === id ? { ...g, statusOverride: status ?? undefined } : g)),
        });
      },
      placeOnPath: (id, pathId) => {
        if (!get().paths.some((p) => p.id === pathId)) return;
        const maxPriority = get().goals.reduce(
          (m, g) => (g.id !== id && g.pathId === pathId && g.priority !== undefined ? Math.max(m, g.priority) : m),
          -1
        );
        set({ goals: get().goals.map((g) => (g.id === id ? { ...g, pathId, priority: maxPriority + 1 } : g)) });
      },
      removeFromPath: (id) => {
        set({ goals: get().goals.map((g) => (g.id === id ? { ...g, pathId: undefined, priority: undefined } : g)) });
      },
      addAttachment: (goalId, attachment) => {
        set({
          goals: get().goals.map((g) =>
            g.id === goalId ? { ...g, attachments: [...(g.attachments ?? []), attachment] } : g
          ),
        });
      },
      setAttachmentFileId: (goalId, attachmentId, fileId) => {
        const has = get().goals.some((g) => g.id === goalId && g.attachments?.some((a) => a.id === attachmentId));
        if (!has) return false;
        set({
          goals: get().goals.map((g) =>
            g.id === goalId ? { ...g, attachments: g.attachments?.map((a) => (a.id === attachmentId ? { ...a, fileId } : a)) } : g
          ),
        });
        return true;
      },
      removeAttachment: (goalId, attachmentId) => {
        set({
          goals: get().goals.map((g) =>
            g.id === goalId ? { ...g, attachments: (g.attachments ?? []).filter((a) => a.id !== attachmentId) } : g
          ),
        });
      },

      addSubGoal: (goalId, data) => {
        const id = nanoid();
        const maxOrder = get()
          .subGoals.filter((sg) => sg.goalId === goalId && sg.parentId === data.parentId)
          .reduce((m, sg) => Math.max(m, sg.order), -1);
        set({
          subGoals: [
            ...get().subGoals,
            { id, goalId, createdAt: new Date().toISOString(), order: maxOrder + 1, ...data },
          ],
        });
        return id;
      },
      updateSubGoal: (id, data) => {
        set({ subGoals: get().subGoals.map((sg) => (sg.id === id ? { ...sg, ...data } : sg)) });
      },
      deleteSubGoal: (id) => {
        const gone = descendantSubGoalIds(get().subGoals, id);
        gone.add(id);
        set({
          subGoals: get()
            .subGoals.filter((sg) => !gone.has(sg.id))
            .map((sg) => {
              // Siblings that waited on a deleted sub-goal stop waiting.
              if (!sg.dependsOn?.some((d) => gone.has(d))) return sg;
              const rest = sg.dependsOn.filter((d) => !gone.has(d));
              return { ...sg, dependsOn: rest.length > 0 ? rest : undefined };
            }),
          tasks: get().tasks.filter((t) => !gone.has(t.subGoalId)),
          timeEntries: dropEntries(get().timeEntries, get().tasks, [...gone], [...gone]),
        });
      },
      setFlowOffsets: (offsets) => {
        set({ subGoals: get().subGoals.map((sg) => (offsets.has(sg.id) ? { ...sg, flowOffset: offsets.get(sg.id) } : sg)) });
      },
      reorderSubGoals: (orderedIds) => {
        // Only the listed siblings are renumbered — nested sub-goals and every
        // other level must come through untouched.
        const newOrder = new Map(orderedIds.map((id, i) => [id, i]));
        set({
          subGoals: get().subGoals.map((sg) => (newOrder.has(sg.id) ? { ...sg, order: newOrder.get(sg.id)! } : sg)),
        });
      },

      addTask: (subGoalId, data) => {
        set({
          tasks: [
            ...get().tasks,
            { id: nanoid(), subGoalId, status: 'not-started' as Status, createdAt: new Date().toISOString(), ...data },
          ],
        });
      },
      updateTask: (id, data) => {
        set({ tasks: get().tasks.map((t) => (t.id === id ? { ...t, ...data } : t)) });
      },
      cycleTaskStatus: (id) => {
        set({
          tasks: get().tasks.map((t) => {
            if (t.id !== id) return t;
            const next: Status =
              t.status === 'not-started' ? 'in-progress' : t.status === 'in-progress' ? 'completed' : 'not-started';
            return { ...t, status: next, completedAt: next === 'completed' ? new Date().toISOString() : undefined };
          }),
        });
      },
      deleteTask: (id) => {
        set({
          tasks: get().tasks.filter((t) => t.id !== id),
          timeEntries: get().timeEntries.filter((e) => e.targetId !== id),
        });
      },

      addTimeEntry: (data) => {
        set({ timeEntries: [...get().timeEntries, { id: nanoid(), createdAt: new Date().toISOString(), ...data }] });
      },
      deleteTimeEntry: (id) => {
        set({ timeEntries: get().timeEntries.filter((e) => e.id !== id) });
      },
    }),
    { name: 'goals-roadmap', version: GOAL_STORE_VERSION, migrate: (state, version) => migrateGoalStore(state, version) as GoalState }
  )
);
