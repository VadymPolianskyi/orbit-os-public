import type { Goal, Status } from '../types';

// Goal → goal dependencies ("I can't really start this until those are done").
// `Goal.dependsOn` holds the ids of the goals it waits on. They may live on any path.
type Dep = Pick<Goal, 'id' | 'dependsOn'>;

/** Ids of every goal that depends on `id`, directly or through a chain. */
export function dependentsClosure(goals: Dep[], id: string): Set<string> {
  const out = new Set<string>();
  const stack = [id];
  while (stack.length > 0) {
    const current = stack.pop()!;
    for (const g of goals) {
      if (g.dependsOn?.includes(current) && !out.has(g.id)) {
        out.add(g.id);
        stack.push(g.id);
      }
    }
  }
  return out;
}

/**
 * The goals `id` may be made to depend on: everything except itself and the goals
 * that already (transitively) wait on it — picking one of those would close a loop
 * where nothing could ever start.
 */
export function candidateDependencies<T extends Dep>(goals: T[], id: string): T[] {
  const blocked = dependentsClosure(goals, id);
  return goals.filter((g) => g.id !== id && !blocked.has(g.id));
}

/** The id of a goal that sits on a dependency loop (or depends on itself), or null if there is none. */
export function findDependencyCycle(goals: Dep[]): string | null {
  const byId = new Map(goals.map((g) => [g.id, g]));
  const state = new Map<string, 'visiting' | 'done'>();

  const visit = (id: string): string | null => {
    if (state.get(id) === 'done') return null;
    if (state.get(id) === 'visiting') return id;
    state.set(id, 'visiting');
    for (const dep of byId.get(id)?.dependsOn ?? []) {
      if (!byId.has(dep)) continue;
      const hit = visit(dep);
      if (hit) return hit;
    }
    state.set(id, 'done');
    return null;
  };

  for (const g of goals) {
    const hit = visit(g.id);
    if (hit) return hit;
  }
  return null;
}

/** One row in the "depends on" picker. */
export interface DependencyOption {
  id: string;
  title: string;
  icon?: string;
  status: Status;
  hint?: string; // small right-aligned text, e.g. the goal's path
}

type OptionSource = Pick<Goal, 'id' | 'dependsOn' | 'title' | 'icon'> & { status: Status };

/** Everything `id` may depend on among `nodes` (its siblings), cycle-safe. Pass no `id` when creating. */
export function dependencyOptions(nodes: (OptionSource & { hint?: string })[], id: string | undefined): DependencyOption[] {
  const allowed = id ? candidateDependencies(nodes, id) : nodes;
  return allowed.map((n) => ({ id: n.id, title: n.title, icon: n.icon, status: n.status, hint: n.hint }));
}

/**
 * Puts every item after the items it depends on, changing the given order as little as possible: the
 * result is the input order, except that an item waits until all its dependencies (that are in the list)
 * have been placed. Dependencies on things outside the list are ignored; a loop (which the UI prevents)
 * can't hang it — the leftovers just keep their order.
 */
export function orderByDependencies<T extends { id: string; dependsOn?: string[] }>(items: T[]): T[] {
  const ids = new Set(items.map((i) => i.id));
  const remaining = [...items];
  const placed = new Set<string>();
  const out: T[] = [];
  while (remaining.length > 0) {
    const ready = remaining.findIndex((it) => (it.dependsOn ?? []).every((d) => d === it.id || !ids.has(d) || placed.has(d)));
    const [next] = remaining.splice(ready === -1 ? 0 : ready, 1);
    out.push(next);
    placed.add(next.id);
  }
  return out;
}

/** `id` itself, everything it waits on and everything that waits on it, near or far: its chain of connections. */
export function connectedIds(items: Dep[], id: string): Set<string> {
  const byId = new Map(items.map((i) => [i.id, i]));
  const out = dependentsClosure(items, id);
  out.add(id);
  const seen = new Set([id]);
  const stack = [id];
  while (stack.length > 0) {
    for (const dep of byId.get(stack.pop()!)?.dependsOn ?? []) {
      if (!byId.has(dep) || seen.has(dep)) continue;
      seen.add(dep);
      out.add(dep);
      stack.push(dep);
    }
  }
  return out;
}

/** The step to work on next: the first one that isn't done and isn't waiting — a started one before the rest. */
export function nextUp<T extends { status: Status; waitingOn: unknown[] }>(steps: T[]): T | undefined {
  const ready = steps.filter((s) => s.status !== 'completed' && s.waitingOn.length === 0);
  return ready.find((s) => s.status === 'in-progress') ?? ready[0];
}
