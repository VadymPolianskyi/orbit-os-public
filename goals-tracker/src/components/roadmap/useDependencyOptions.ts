import { useMemo } from 'react';
import { useRoadmapData, type RoadmapNode } from '../../hooks/useRoadmapData';
import { useGoalStore } from '../../store/goalStore';
import { dependencyOptions, type DependencyOption } from '../../utils/dependencies';
import { findSiblings } from '../../utils/roadmapTree';
import { t } from '../../i18n';

/**
 * What a goal or sub-goal may be made to depend on: other goals (any path) for a
 * goal, its siblings for a sub-goal. `subject` is the node being edited, or — when
 * creating — `{ parent }` (the node it'll go under) or `'goal'` for a new goal.
 */
export type DependencySubject = RoadmapNode | { parent: RoadmapNode } | 'goal';

export function useDependencyOptions(subject: DependencySubject): DependencyOption[] {
  const goals = useRoadmapData();
  const paths = useGoalStore((s) => s.paths);

  return useMemo(() => {
    const pathName = new Map(paths.map((p) => [p.id, p.name]));
    if (subject === 'goal' || (typeof subject === 'object' && 'kind' in subject && subject.kind === 'goal')) {
      const id = subject === 'goal' ? undefined : subject.id;
      return dependencyOptions(goals.map((g) => ({ ...g, hint: g.pathId ? pathName.get(g.pathId) : t('roadmap.unplaced.hintShort') })), id);
    }
    if ('parent' in subject) return dependencyOptions(subject.parent.subGoals, undefined);
    return dependencyOptions(findSiblings(goals, subject), subject.id);
  }, [goals, paths, subject]);
}
