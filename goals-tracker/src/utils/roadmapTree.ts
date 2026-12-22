import { formatMeasure, rollup, type Rollup } from './progress';
import { orderByDependencies } from './dependencies';
import { t } from '../i18n';
import type { Goal, GoalPath, SubGoal, Task, TimeEntry, Status } from '../types';

// The flat store arrays, denormalized into a nested, progress-enriched tree.
// Goals and sub-goals share the same "node" surface (title, tags, status,
// progress, minutes, dependencies, nested `subGoals`…) so views can treat them
// uniformly; `kind` tells them apart.

interface NodeStats {
  progress: number;
  status: Status;
  taskCount: number; // real tasks in the whole subtree (not the progress units in `Rollup`)
  tasksDone: number; // …of which completed
  descendantCount: number; // nested sub-goals in the whole subtree
  minutes: number; // time logged on everything in the subtree
}

/** A goal or sub-goal as seen from another node's dependency list. */
export interface NodeRef {
  id: string;
  title: string;
  icon?: string;
  status: Status;
}
export type GoalRef = NodeRef;

/** Dependencies resolve among siblings — goals among goals, a sub-goal among its parent's sub-goals. */
interface Linked {
  dependencies: NodeRef[]; // what it depends on (ids that no longer exist are dropped)
  dependents: NodeRef[]; // what depends on it
  waitingOn: NodeRef[]; // the unfinished ones among `dependencies` — empty once the node itself is completed
}

export interface RoadmapTask extends Task {
  minutes: number; // time logged on this task
}

export interface RoadmapSubGoal extends SubGoal, NodeStats, Linked {
  kind: 'subgoal';
  tasks: RoadmapTask[]; // this sub-goal's own tasks only
  subGoals: RoadmapSubGoal[];
  ownMinutes: number; // time logged on the sub-goal itself plus its own tasks (not nested sub-goals)
}

export interface RoadmapGoal extends Goal, NodeStats, Linked {
  kind: 'goal';
  subGoals: RoadmapSubGoal[];
}

export type RoadmapNode = RoadmapGoal | RoadmapSubGoal;

interface Built<T> {
  node: T;
  rollup: Rollup;
}

const NO_LINKS: Linked = { dependencies: [], dependents: [], waitingOn: [] };

/**
 * Resolves `dependsOn` among `items` (siblings). Needs every item's final status, so it
 * runs once the whole sibling group is built.
 */
function linkSiblings<T extends { id: string; title: string; icon?: string; status: Status; dependsOn?: string[] }>(
  items: T[],
  reorder = true
): (T & Linked)[] {
  // Siblings are listed after what they depend on, whatever their manual order says.
  if (reorder) items = orderByDependencies(items);
  const refs = new Map<string, NodeRef>(items.map((n) => [n.id, { id: n.id, title: n.title, icon: n.icon, status: n.status }]));
  return items.map((n) => {
    const dependencies = (n.dependsOn ?? []).filter((id) => id !== n.id && refs.has(id)).map((id) => refs.get(id)!);
    return {
      ...n,
      dependencies,
      dependents: items.filter((o) => o.id !== n.id && o.dependsOn?.includes(n.id)).map((o) => refs.get(o.id)!),
      waitingOn: n.status === 'completed' ? [] : dependencies.filter((d) => d.status !== 'completed'),
    };
  });
}

interface Ctx {
  childrenOf: Map<string, SubGoal[]>;
  tasksOf: Map<string, Task[]>;
  minutesOf: Map<string, number>; // time entries summed per sub-goal / task id
}

function buildSubGoal(sg: SubGoal, ctx: Ctx): Built<RoadmapSubGoal> {
  const tasks: RoadmapTask[] = (ctx.tasksOf.get(sg.id) ?? []).map((t) => ({ ...t, minutes: ctx.minutesOf.get(t.id) ?? 0 }));
  const children = (ctx.childrenOf.get(sg.id) ?? []).map((c) => buildSubGoal(c, ctx));
  const r = rollup(
    sg.statusOverride,
    tasks.map((t) => t.status),
    children.map((c) => c.rollup),
    sg.measure
  );
  const ownMinutes = (ctx.minutesOf.get(sg.id) ?? 0) + tasks.reduce((n, t) => n + t.minutes, 0);
  return {
    rollup: r,
    node: {
      ...sg,
      ...NO_LINKS,
      kind: 'subgoal',
      tasks,
      subGoals: linkSiblings(children.map((c) => c.node)),
      progress: r.progress,
      status: r.status,
      taskCount: tasks.length + children.reduce((n, c) => n + c.node.taskCount, 0),
      tasksDone: tasks.filter((t) => t.status === 'completed').length + children.reduce((n, c) => n + c.node.tasksDone, 0),
      descendantCount: children.reduce((n, c) => n + 1 + c.node.descendantCount, 0),
      ownMinutes,
      minutes: ownMinutes + children.reduce((n, c) => n + c.node.minutes, 0),
    },
  };
}

const byOrder = (a: SubGoal, b: SubGoal) => a.order - b.order;

// Placed goals first — grouped by path (in tab order), then by position within the
// path — then unplaced goals in creation order. That keeps "first active goal"
// consumers (Progress page, the hub's topGoal) pointing at a real path frontier
// rather than an unconnected goal that just happens to sort first.
function byPathThenCreated(pathOrder: Map<string, number>) {
  return (a: Goal, b: Goal) => {
    const ao = a.pathId === undefined ? undefined : pathOrder.get(a.pathId);
    const bo = b.pathId === undefined ? undefined : pathOrder.get(b.pathId);
    if (ao !== undefined && bo !== undefined) return ao - bo || (a.priority ?? 0) - (b.priority ?? 0);
    if (ao !== undefined) return -1;
    if (bo !== undefined) return 1;
    return a.createdAt.localeCompare(b.createdAt);
  };
}

export function buildRoadmap(
  goals: Goal[],
  subGoals: SubGoal[],
  tasks: Task[],
  paths: GoalPath[],
  timeEntries: TimeEntry[] = []
): RoadmapGoal[] {
  const pathOrder = new Map(paths.map((p) => [p.id, p.order]));
  // A goal is placed only if its path still exists and it has a position on it;
  // anything half-set (stale path id, missing priority) reads as unplaced.
  const normalized = goals.map((g) =>
    g.pathId !== undefined && g.priority !== undefined && pathOrder.has(g.pathId)
      ? g
      : g.pathId === undefined && g.priority === undefined
        ? g
        : { ...g, pathId: undefined, priority: undefined }
  );
  const tasksOf = new Map<string, Task[]>();
  for (const t of tasks) tasksOf.set(t.subGoalId, [...(tasksOf.get(t.subGoalId) ?? []), t]);
  const minutesOf = new Map<string, number>();
  for (const e of timeEntries) minutesOf.set(e.targetId, (minutesOf.get(e.targetId) ?? 0) + e.minutes);

  const subIds = new Set(subGoals.map((sg) => sg.id));
  // Key = parent sub-goal id, or the goal id for direct children. A sub-goal
  // whose parent no longer exists is treated as a direct child of its goal
  // rather than silently vanishing from the tree.
  const childrenOf = new Map<string, SubGoal[]>();
  for (const sg of [...subGoals].sort(byOrder)) {
    const key = sg.parentId && subIds.has(sg.parentId) && sg.parentId !== sg.id ? sg.parentId : sg.goalId;
    childrenOf.set(key, [...(childrenOf.get(key) ?? []), sg]);
  }
  const ctx: Ctx = { childrenOf, tasksOf, minutesOf };

  const built = normalized.sort(byPathThenCreated(pathOrder)).map((g): Omit<RoadmapGoal, keyof Linked> => {
    const children = (childrenOf.get(g.id) ?? []).map((c) => buildSubGoal(c, ctx));
    const r = rollup(
      g.statusOverride,
      [],
      children.map((c) => c.rollup)
    );
    return {
      ...g,
      kind: 'goal',
      subGoals: linkSiblings(children.map((c) => c.node)),
      progress: r.progress,
      status: r.status,
      taskCount: children.reduce((n, c) => n + c.node.taskCount, 0),
      tasksDone: children.reduce((n, c) => n + c.node.tasksDone, 0),
      descendantCount: children.reduce((n, c) => n + 1 + c.node.descendantCount, 0),
      minutes: children.reduce((n, c) => n + c.node.minutes, 0),
    };
  });

  // A path lists its goals after the goals they depend on — so editing a dependency re-sorts the path —
  // with the manual order deciding everything else. Only same-path dependencies count: the goals of one
  // path form one run in `built`, and a dependency on another path's goal mustn't pull anything out of it.
  const ordered: typeof built = [];
  for (let i = 0; i < built.length; ) {
    let j = i + 1;
    if (built[i].pathId !== undefined) while (j < built.length && built[j].pathId === built[i].pathId) j++;
    ordered.push(...(built[i].pathId === undefined ? [built[i]] : orderByDependencies(built.slice(i, j))));
    i = j;
  }

  // Goal dependencies need every goal's final status, so they're resolved in a second pass.
  return linkSiblings(ordered, false);
}

/** The sub-goals that share `sub`'s parent (itself included), in order — what its dependencies are picked from. */
export function findSiblings(goals: RoadmapGoal[], sub: Pick<SubGoal, 'id' | 'goalId' | 'parentId'>): RoadmapSubGoal[] {
  const goal = goals.find((g) => g.id === sub.goalId);
  if (!goal) return [];
  if (!sub.parentId) return goal.subGoals;
  const parent = findNodePath(goals, sub.parentId)?.at(-1);
  return parent?.subGoals ?? [];
}

/** Root-to-node chain (inclusive) for the node with `id`, or null if it isn't in the tree. */
export function findNodePath(goals: RoadmapGoal[], id: string): RoadmapNode[] | null {
  function walk(node: RoadmapNode, trail: RoadmapNode[]): RoadmapNode[] | null {
    const here = [...trail, node];
    if (node.id === id) return here;
    for (const child of node.subGoals) {
      const found = walk(child, here);
      if (found) return found;
    }
    return null;
  }
  for (const g of goals) {
    const found = walk(g, []);
    if (found) return found;
  }
  return null;
}

/** Ids of every sub-goal nested anywhere below `rootId` (a sub-goal id), excluding `rootId` itself. */
export function descendantSubGoalIds(subGoals: SubGoal[], rootId: string): Set<string> {
  const childrenOf = new Map<string, string[]>();
  for (const sg of subGoals) {
    if (sg.parentId) childrenOf.set(sg.parentId, [...(childrenOf.get(sg.parentId) ?? []), sg.id]);
  }
  const out = new Set<string>();
  const stack = [rootId];
  while (stack.length > 0) {
    for (const child of childrenOf.get(stack.pop()!) ?? []) {
      if (!out.has(child)) {
        out.add(child);
        stack.push(child);
      }
    }
  }
  return out;
}

export interface NextStep {
  task: Task;
  trail: string[]; // titles of the sub-goals between the node and the task, outermost first
}

/**
 * The open tasks anywhere under `node`, most useful first: started ones, then by
 * due date (undated last), then in tree order. `total` counts every open task so a
 * caller showing only the first few can say how many more there are.
 */
export function nextSteps(node: RoadmapNode, limit: number): { steps: NextStep[]; total: number } {
  const open: NextStep[] = [];
  // The node's own title isn't part of a trail — the caller already knows where it is.
  const walk = (n: RoadmapNode, trail: string[]) => {
    if (n.kind === 'subgoal') {
      for (const task of n.tasks) if (task.status !== 'completed') open.push({ task, trail });
    }
    for (const c of n.subGoals) walk(c, [...trail, c.title]);
  };
  walk(node, []);

  const rank = (s: NextStep) => (s.task.status === 'in-progress' ? 0 : 1);
  const due = (s: NextStep) => s.task.dueDate ?? '9999-12-31';
  const sorted = open
    .map((step, i) => ({ step, i }))
    .sort((a, b) => rank(a.step) - rank(b.step) || due(a.step).localeCompare(due(b.step)) || a.i - b.i)
    .map((x) => x.step);
  return { steps: sorted.slice(0, limit), total: open.length };
}

/**
 * Is this node's progress a hand-kept counter? Only for a sub-goal with a counter and nothing beneath it
 * (no tasks, no sub-goals) — otherwise progress follows the tasks automatically and the counter is inert.
 */
export function usesMeasure(n: RoadmapNode): n is RoadmapSubGoal & { measure: NonNullable<RoadmapSubGoal['measure']> } {
  return n.kind === 'subgoal' && n.measure !== undefined && n.tasks.length === 0 && n.subGoals.length === 0;
}

/** The one counter shown for a node: "11/17 tasks" when it has tasks, its hand-kept "150/300 pages" when it's a bare leaf. */
export function counterText(n: RoadmapNode): string | null {
  if (usesMeasure(n)) return formatMeasure(n.measure);
  return n.taskCount > 0 ? t('roadmap.counterTasks', { done: n.tasksDone, count: n.taskCount }) : null;
}
