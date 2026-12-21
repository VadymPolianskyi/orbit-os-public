import { useGoalStore } from '../store/goalStore';
import { toast } from '../store/toastStore';
import { t } from '../i18n';
import type { Goal, SubGoal, Task, TimeEntry } from '../types';

// "Deleted — Undo". Instead of asking before every delete, the delete happens at once and a toast
// offers to take it back. Undo re-inserts exactly what the delete removed (and the dependency links it
// stripped from other nodes) and leaves everything done in the meantime alone.

export interface Slices {
  goals: Goal[];
  subGoals: SubGoal[];
  tasks: Task[];
  timeEntries: TimeEntry[];
}

type Item = { id: string; dependsOn?: string[] };

const same = (a: string[] | undefined, b: string[] | undefined) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

function mergeBack<T extends Item>(before: T[], after: T[], current: T[]): T[] {
  const afterById = new Map(after.map((x) => [x.id, x]));
  const currentById = new Map(current.map((x) => [x.id, x]));
  const out: T[] = [];
  const placed = new Set<string>();

  for (const b of before) {
    const a = afterById.get(b.id);
    if (!a) {
      out.push(b); // the delete removed it — put it back as it was
      placed.add(b.id);
      continue;
    }
    const cur = currentById.get(b.id);
    if (!cur) continue; // gone since (deleted again, say) — stays gone
    // The delete may have stripped a dependency link from it; restore the link unless it was edited since.
    out.push(!same(b.dependsOn, a.dependsOn) && same(cur.dependsOn, a.dependsOn) ? { ...cur, dependsOn: b.dependsOn } : cur);
    placed.add(b.id);
  }
  for (const c of current) if (!placed.has(c.id)) out.push(c); // created since
  return out;
}

/** The state after undoing the change that took `before` to `after`, applied on top of `current`. */
export function restoreDeleted(before: Slices, after: Slices, current: Slices): Slices {
  return {
    goals: mergeBack(before.goals, after.goals, current.goals),
    subGoals: mergeBack(before.subGoals, after.subGoals, current.subGoals),
    tasks: mergeBack(before.tasks, after.tasks, current.tasks),
    timeEntries: mergeBack(before.timeEntries, after.timeEntries, current.timeEntries),
  };
}

const pick = (s: Slices): Slices => ({ goals: s.goals, subGoals: s.subGoals, tasks: s.tasks, timeEntries: s.timeEntries });

/** Run a delete and offer Undo in a toast. */
export function withUndo(message: string, action: () => void) {
  const before = pick(useGoalStore.getState());
  action();
  const after = pick(useGoalStore.getState());
  toast(message, {
    action: {
      label: t('shared.undo'),
      onClick: () => useGoalStore.setState(restoreDeleted(before, after, pick(useGoalStore.getState()))),
    },
  });
}
