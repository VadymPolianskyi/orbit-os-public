import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useDueThisWeek } from './useDueThisWeek';
import type { RoadmapGoal, RoadmapSubGoal, RoadmapTask } from './useRoadmapData';
import type { Status } from '../types';

// useDueThisWeek is a plain function (no React hooks inside), so it's called directly.

const task = (id: string, status: Status, dueDate?: string): RoadmapTask => ({
  minutes: 0,
  id,
  subGoalId: 's',
  title: `T ${id}`,
  status,
  dueDate,
  createdAt: '',
});
const stats = { progress: 0, taskCount: 0, tasksDone: 0, descendantCount: 0, minutes: 0 };
const links = { dependencies: [], dependents: [], waitingOn: [] };
const subGoal = (id: string, goalId: string, over: Partial<RoadmapSubGoal> = {}): RoadmapSubGoal => ({
  id,
  goalId,
  title: `Sub ${id}`,
  order: 0,
  createdAt: '',
  kind: 'subgoal',
  status: 'not-started',
  tasks: [],
  subGoals: [],
  ownMinutes: 0,
  ...links,
  ...stats,
  ...over,
});
const goal = (id: string, status: Status, targetDate: string | undefined, tasks: RoadmapTask[] = []): RoadmapGoal => ({
  id,
  title: `G ${id}`,
  createdAt: '',
  kind: 'goal',
  targetDate,
  status,
  subGoals: [subGoal('s', id, { title: 'Sub', tasks })],
  ...links,
  ...stats,
});

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-09-22T12:00:00-03:00'));
});
afterEach(() => vi.useRealTimers());

describe('useDueThisWeek', () => {
  it('lists overdue and due-within-7-days goals and tasks, most urgent first', () => {
    const items = useDueThisWeek([
      goal('a', 'in-progress', '2026-09-25', [
        task('t1', 'not-started', '2026-09-20'),
        task('t2', 'in-progress', '2026-10-30'), // on-track — excluded
        task('t3', 'completed', '2026-09-01'), // completed — excluded
        task('t4', 'not-started'), // no date — excluded
      ]),
      goal('b', 'completed', '2026-09-21'), // completed goal — excluded
      goal('c', 'not-started', undefined, [task('t5', 'not-started', '2026-09-22')]),
    ]);
    expect(items.map((i) => [i.id, i.urgency, i.daysUntil])).toEqual([
      ['task:t1', 'overdue', -2],
      ['task:t5', 'due-soon', 0],
      ['goal:a', 'due-soon', 3],
    ]);
    expect(items[0].context).toBe('G a › Sub');
    expect(items[2].kind).toBe('goal');
  });

  it('still lists open tasks under a completed goal', () => {
    const items = useDueThisWeek([goal('b', 'completed', '2026-09-21', [task('t', 'not-started', '2026-09-23')])]);
    expect(items.map((i) => i.id)).toEqual(['task:t']);
  });

  it('reaches sub-goals and tasks at any depth, with the full breadcrumb', () => {
    const deepTask = task('deep', 'not-started', '2026-09-23');
    const g = goal('a', 'in-progress', undefined);
    g.subGoals = [
      subGoal('s', 'a', {
        title: 'Sub',
        targetDate: '2026-09-24',
        subGoals: [subGoal('y', 'a', { title: 'Mid', status: 'completed', targetDate: '2026-09-21', subGoals: [subGoal('z', 'a', { title: 'Deep', tasks: [deepTask] })] })],
      }),
    ];
    const items = useDueThisWeek([g]);
    expect(items.map((i) => [i.id, i.kind, i.context])).toEqual([
      ['task:deep', 'task', 'G a › Sub › Mid › Deep'],
      ['subgoal:s', 'subgoal', 'G a'], // 'y' is completed, so its date is ignored
    ]);
  });

  it('returns [] for no goals', () => {
    expect(useDueThisWeek([])).toEqual([]);
  });
});
