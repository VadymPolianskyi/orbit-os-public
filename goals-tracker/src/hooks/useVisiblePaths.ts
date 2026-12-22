import { useMemo } from 'react';
import { useGoalStore } from '../store/goalStore';
import { visiblePaths } from '../utils/paths';

/** The roadmap's paths in tab order, without an empty leftover "Main". */
export function useVisiblePaths() {
  const paths = useGoalStore((s) => s.paths);
  const goals = useGoalStore((s) => s.goals);
  return useMemo(() => visiblePaths(paths, goals), [paths, goals]);
}
