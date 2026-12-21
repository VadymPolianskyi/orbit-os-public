import type { Measure, Status } from '../types';

// Everything a node (goal or sub-goal) reports about its whole subtree.
export interface Rollup {
  status: Status;
  progress: number; // 0-100, weighted by task count across the whole subtree
  done: number;
  total: number;
  // Whether this node says anything about its parent's status. An untouched
  // empty sub-goal doesn't — it must not drag a parent's number or status
  // around just for existing.
  counts: boolean;
}

// Pure aggregation of a flat list of statuses: all completed -> completed,
// any started -> in-progress, otherwise (or when empty) not-started.
export function deriveStatus(statuses: Status[]): Status {
  if (statuses.length === 0) return 'not-started';
  if (statuses.every((s) => s === 'completed')) return 'completed';
  if (statuses.some((s) => s !== 'not-started')) return 'in-progress';
  return 'not-started';
}

/** How far a counter has got, 0..1 — or null when it isn't a usable counter (total must be > 0). */
export function measureFraction(m: Measure | undefined): number | null {
  if (!m || !Number.isFinite(m.done) || !Number.isFinite(m.total) || m.total <= 0) return null;
  return Math.min(1, Math.max(0, m.done / m.total));
}

export function measureStatus(m: Measure | undefined): Status | null {
  const f = measureFraction(m);
  if (f === null) return null;
  return f >= 1 ? 'completed' : f > 0 ? 'in-progress' : 'not-started';
}

/**
 * Rolls a node up from its own tasks and its already-rolled-up child sub-goals.
 *
 * - Progress is weighted by TASK COUNT over the whole subtree, not an average of
 *   child percentages: a sub-goal with 12 tasks moves the number more than one with 1.
 * - Children that `count` nothing (no tasks, no override) are excluded from both the
 *   numbers and the status, so an empty sub-goal doesn't hold a parent at 0%.
 * - A `measure` counter (pages read, course steps…) is for things you can't break down: it only
 *   counts while the node has nothing beneath it — no tasks, no sub-goals that count. As soon as
 *   there's structure, progress follows that automatically and the counter is ignored (kept in
 *   the data, but inert). Used, it's one unit of progress worth its fraction — 150 of 300 pages
 *   is half a unit — so it mixes fairly with sibling sub-goals whatever its own unit is, and it
 *   feeds the status.
 * - `override` wins for the status. It's also the only way to close an *empty* leaf:
 *   an empty node manually set to 'completed' counts as one finished unit.
 */
export function rollup(
  override: Status | undefined,
  ownTaskStatuses: Status[],
  children: Rollup[],
  measure?: Measure
): Rollup {
  const counting = children.filter((c) => c.counts);
  const hasStructure = ownTaskStatuses.length > 0 || counting.length > 0;
  const fraction = hasStructure ? null : measureFraction(measure);
  let done = ownTaskStatuses.filter((s) => s === 'completed').length + counting.reduce((n, c) => n + c.done, 0) + (fraction ?? 0);
  let total = ownTaskStatuses.length + counting.reduce((n, c) => n + c.total, 0) + (fraction === null ? 0 : 1);
  const derived = deriveStatus([
    ...ownTaskStatuses,
    ...counting.map((c) => c.status),
    ...(fraction === null ? [] : [measureStatus(measure)!]),
  ]);

  if (total === 0 && override === 'completed') {
    done = 1;
    total = 1;
  }

  return {
    status: override ?? derived,
    progress: total === 0 ? 0 : Math.round((done / total) * 100),
    done,
    total,
    counts: total > 0 || override !== undefined,
  };
}

/** "150/300 pages", "4/17 steps", "50%" (a percent counter out of 100). */
export function formatMeasure(m: Measure): string {
  if (m.unit === '%' && m.total === 100) return `${m.done}%`;
  return `${m.done}/${m.total}${m.unit ? ` ${m.unit}` : ''}`;
}
