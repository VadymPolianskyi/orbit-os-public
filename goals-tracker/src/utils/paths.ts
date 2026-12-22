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

/**
 * The paths worth showing, in tab order. The automatic "Main" path (see above) is left out once nothing
 * is on it and there's another path to go to: nobody made it, so an empty tab for it only confuses.
 * A path the user created always shows, empty or not, and so does "Main" once they rename it.
 */
export function visiblePaths(paths: GoalPath[], goals: Pick<Goal, 'pathId'>[]): GoalPath[] {
  return paths
    .filter((p) => paths.length === 1 || p.id !== LEGACY_PATH_ID || p.name !== LEGACY_PATH_NAME || goals.some((g) => g.pathId === p.id))
    .sort((a, b) => a.order - b.order);
}

/**
 * Which path the map opens on. A path picked in this session (`chosen`) is respected even when empty: the
 * user may be about to fill it. Otherwise it's the remembered one, unless that's empty and another isn't.
 */
export function resolveActivePath(visible: GoalPath[], goals: Pick<Goal, 'pathId'>[], pathId: string | null, chosen: boolean): GoalPath | null {
  const stored = visible.find((p) => p.id === pathId);
  const hasGoals = (p: GoalPath) => goals.some((g) => g.pathId === p.id);
  if (stored && (chosen || hasGoals(stored))) return stored;
  return visible.find(hasGoals) ?? stored ?? visible[0] ?? null;
}
