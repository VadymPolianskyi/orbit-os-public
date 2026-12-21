import { useMemo } from 'react';
import { useGoalStore } from '../store/goalStore';
import { buildRoadmap, type RoadmapGoal } from '../utils/roadmapTree';

export type { RoadmapGoal, RoadmapSubGoal, RoadmapNode, RoadmapTask, GoalRef, NodeRef } from '../utils/roadmapTree';

// Memoized: GoalsBridge re-posts to the hub whenever this array's identity changes.
export function useRoadmapData(): RoadmapGoal[] {
  const goals = useGoalStore((s) => s.goals);
  const subGoals = useGoalStore((s) => s.subGoals);
  const tasks = useGoalStore((s) => s.tasks);
  const paths = useGoalStore((s) => s.paths);
  const timeEntries = useGoalStore((s) => s.timeEntries);
  return useMemo(() => buildRoadmap(goals, subGoals, tasks, paths, timeEntries), [goals, subGoals, tasks, paths, timeEntries]);
}
