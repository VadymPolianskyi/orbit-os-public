import type { Goal, GoalPath } from '../types';

export const LEGACY_PATH_ID = 'main';
export const LEGACY_PATH_NAME = 'Main';

/**
 * Before paths existed there was one implicit roadmap: a goal was "placed" iff it
 * had a `priority`. This gives those goals a path to live on — an explicit "Main"
 * one — and leaves everything else alone. Returns the same arrays (by identity)
 * when there's nothing to adopt, so it's safe to call on every load/import.
 */
export function adoptLegacyPlacedGoals(goals: Goal[], paths: GoalPath[]): { goals: Goal[]; paths: GoalPath[] } {
  const orphans = goals.filter((g) => g.priority !== undefined && g.pathId === undefined);
  if (orphans.length === 0) return { goals, paths };

  const main: GoalPath =
    paths.find((p) => p.id === LEGACY_PATH_ID) ?? {
      id: LEGACY_PATH_ID,
      name: LEGACY_PATH_NAME,
      order: paths.reduce((m, p) => Math.max(m, p.order), -1) + 1,
      createdAt: new Date().toISOString(),
    };
  return {
    goals: goals.map((g) => (g.priority !== undefined && g.pathId === undefined ? { ...g, pathId: main.id } : g)),
    paths: paths.some((p) => p.id === main.id) ? paths : [...paths, main],
  };
}
