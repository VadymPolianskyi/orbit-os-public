import { dueDateUrgency, daysUntilDue } from '../utils/dueDateStatus';
import type { RoadmapGoal, RoadmapNode } from './useRoadmapData';

export interface DueItem {
  id: string;
  kind: 'goal' | 'subgoal' | 'task';
  title: string;
  context?: string; // breadcrumb of the ancestors: "Goal title › Sub-goal title"
  dueDate: string;
  urgency: 'overdue' | 'due-soon';
  daysUntil: number;
}

// Flattens goals, sub-goals (at any depth) and their tasks into a single
// "needs attention soon" list — overdue and due-within-7-days items only, most
// urgent (most overdue) first. Completed items are excluded: a due date on
// something already done isn't useful information, and this must never feed
// back into status/progress.
export function useDueThisWeek(goals: RoadmapGoal[]): DueItem[] {
  const items: DueItem[] = [];

  function add(base: Omit<DueItem, 'urgency' | 'daysUntil' | 'dueDate'>, dueDate: string | undefined) {
    const urgency = dueDateUrgency(dueDate);
    if (urgency === 'overdue' || urgency === 'due-soon') {
      items.push({ ...base, dueDate: dueDate!, urgency, daysUntil: daysUntilDue(dueDate)! });
    }
  }

  function walk(node: RoadmapNode, ancestors: string[]) {
    if (node.status !== 'completed') {
      add(
        {
          id: `${node.kind}:${node.id}`,
          kind: node.kind,
          title: node.title,
          context: ancestors.length > 0 ? ancestors.join(' › ') : undefined,
        },
        node.targetDate
      );
    }
    const here = [...ancestors, node.title];
    if (node.kind === 'subgoal') {
      for (const task of node.tasks) {
        if (task.status === 'completed') continue;
        add({ id: `task:${task.id}`, kind: 'task', title: task.title, context: here.join(' › ') }, task.dueDate);
      }
    }
    for (const child of node.subGoals) walk(child, here);
  }

  goals.forEach((g) => walk(g, []));
  return items.sort((a, b) => a.daysUntil - b.daysUntil);
}
