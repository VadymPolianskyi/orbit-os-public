import { describe, expect, it } from 'vitest';
import { buildRoadmap, counterText, descendantSubGoalIds, findNodePath, findSiblings, nextSteps, usesMeasure } from './roadmapTree';
import type { Goal, GoalPath, Status, SubGoal, Task, TimeEntry } from '../types';

const T = '2026-01-01T00:00:00.000Z';
const PATHS: GoalPath[] = [{ id: 'p', name: 'P', order: 0, createdAt: T }];
// A goal given a priority sits on path 'p'.
const goal = (id: string, priority?: number, extra: Partial<Goal> = {}): Goal => ({
  id,
  title: id,
  createdAt: T,
  ...(priority !== undefined ? { priority, pathId: 'p' } : {}),
  ...extra,
});
const build = (goals: Goal[], subGoals: SubGoal[], tasks: Task[], paths: GoalPath[] = PATHS, time: TimeEntry[] = []) => buildRoadmap(goals, subGoals, tasks, paths, time);
const time = (id: string, kind: TimeEntry['kind'], targetId: string, minutes: number): TimeEntry => ({ id, kind, targetId, date: '2026-10-01', minutes, createdAt: T });
const sub = (id: string, goalId: string, parentId?: string, order = 0, extra: Partial<SubGoal> = {}): SubGoal => ({
  id,
  goalId,
  parentId,
  title: id,
  order,
  createdAt: T,
  ...extra,
});
const task = (id: string, subGoalId: string, status: Status = 'not-started'): Task => ({ id, subGoalId, title: id, status, createdAt: T });

describe('buildRoadmap', () => {
  it('nests sub-goals under their parent, ordered among siblings', () => {
    const [g] = build(
      [goal('g', 0)],
      [sub('b', 'g', undefined, 1), sub('a', 'g', undefined, 0), sub('a2', 'g', 'a', 1), sub('a1', 'g', 'a', 0), sub('a1x', 'g', 'a1')],
      []
    );
    expect(g.kind).toBe('goal');
    expect(g.subGoals.map((s) => s.id)).toEqual(['a', 'b']);
    const a = g.subGoals[0];
    expect(a.kind).toBe('subgoal');
    expect(a.subGoals.map((s) => s.id)).toEqual(['a1', 'a2']);
    expect(a.subGoals[0].subGoals.map((s) => s.id)).toEqual(['a1x']);
    expect(g.descendantCount).toBe(5);
    expect(a.descendantCount).toBe(3);
  });

  it('rolls progress and status up through every level', () => {
    const [g] = build(
      [goal('g', 0)],
      [sub('a', 'g'), sub('a1', 'g', 'a'), sub('a2', 'g', 'a'), sub('b', 'g', undefined, 1)],
      [task('t1', 'a1', 'completed'), task('t2', 'a2'), task('t3', 'a2'), task('t4', 'b', 'completed')]
    );
    const [a, b] = g.subGoals;
    expect(a.subGoals[0]).toMatchObject({ progress: 100, status: 'completed', taskCount: 1 });
    expect(a.subGoals[1]).toMatchObject({ progress: 0, status: 'not-started', taskCount: 2 });
    expect(a).toMatchObject({ progress: 33, status: 'in-progress', taskCount: 3 });
    expect(b).toMatchObject({ progress: 100, status: 'completed' });
    expect(g).toMatchObject({ progress: 50, status: 'in-progress', taskCount: 4 }); // 2 of 4 tasks
  });

  it('only a sub-goal’s own tasks are listed on it', () => {
    const [g] = build([goal('g', 0)], [sub('a', 'g'), sub('a1', 'g', 'a')], [task('t1', 'a'), task('t2', 'a1')]);
    expect(g.subGoals[0].tasks.map((t) => t.id)).toEqual(['t1']);
    expect(g.subGoals[0].subGoals[0].tasks.map((t) => t.id)).toEqual(['t2']);
  });

  it('lets a manually closed empty leaf count toward its goal', () => {
    const [g] = build(
      [goal('g', 0)],
      [sub('a', 'g', undefined, 0, { statusOverride: 'completed' }), sub('b', 'g', undefined, 1)],
      [task('t', 'b')]
    );
    expect(g.subGoals[0]).toMatchObject({ status: 'completed', progress: 100 });
    expect(g.progress).toBe(50);
  });

  it('keeps placed goals first (in path order), then unplaced by creation', () => {
    const out = build(
      [goal('u2', undefined, { createdAt: '2026-02-01' }), goal('p2', 1), goal('u1', undefined, { createdAt: '2026-01-15' }), goal('p1', 0)],
      [],
      []
    );
    expect(out.map((g) => g.id)).toEqual(['p1', 'p2', 'u1', 'u2']);
  });

  it('orders placed goals by path tab, then position within the path; unplaced last', () => {
    const paths: GoalPath[] = [
      { id: 'work', name: 'Work', order: 1, createdAt: T },
      { id: 'life', name: 'Life', order: 0, createdAt: T },
    ];
    const out = build(
      [
        goal('u', undefined, { createdAt: '2026-01-02' }),
        goal('w2', undefined, { pathId: 'work', priority: 1 }),
        goal('l1', undefined, { pathId: 'life', priority: 5 }),
        goal('w1', undefined, { pathId: 'work', priority: 0 }),
        goal('l0', undefined, { pathId: 'life', priority: 2 }),
      ],
      [],
      [],
      paths
    );
    expect(out.map((g) => g.id)).toEqual(['l0', 'l1', 'w1', 'w2', 'u']);
  });

  it('reads a goal as unplaced when its path is gone or it has only half the placement', () => {
    const out = build(
      [goal('gone', undefined, { pathId: 'deleted', priority: 0 }), goal('noPos', undefined, { pathId: 'p' }), goal('noPath', undefined, { priority: 3 }), goal('ok', 0)],
      [],
      []
    );
    const by = new Map(out.map((g) => [g.id, g]));
    for (const id of ['gone', 'noPos', 'noPath']) expect(by.get(id)).toMatchObject({ pathId: undefined, priority: undefined });
    expect(by.get('ok')).toMatchObject({ pathId: 'p', priority: 0 });
    expect(out[0].id).toBe('ok');
  });

  it('re-homes a sub-goal with a missing parent under its goal, and survives loops without recursing forever', () => {
    const [g] = build(
      [goal('g', 0)],
      [sub('orphan', 'g', 'gone'), sub('self', 'g', 'self'), sub('x', 'g', 'y'), sub('y', 'g', 'x')],
      []
    );
    expect(g.subGoals.map((s) => s.id).sort()).toEqual(['orphan', 'self']);
  });
});

describe('goal dependencies', () => {
  const build3 = () =>
    build(
      [goal('a', 0), goal('b', 1, { dependsOn: ['a', 'ghost', 'b'] }), goal('c', 2, { dependsOn: ['a', 'b'] })],
      [sub('a1', 'a'), sub('b1', 'b')],
      [task('ta', 'a1', 'completed'), task('tb', 'b1')]
    );
  const by = (id: string) => build3().find((g) => g.id === id)!;

  it('resolves dependencies and dependents, dropping unknown ids and self-references', () => {
    expect(by('b').dependencies.map((d) => d.id)).toEqual(['a']);
    expect(by('c').dependencies.map((d) => d.id)).toEqual(['a', 'b']);
    expect(by('a').dependents.map((d) => d.id)).toEqual(['b', 'c']);
    expect(by('b').dependents.map((d) => d.id)).toEqual(['c']);
    expect(by('a').dependencies).toEqual([]);
  });

  it('carries the dependency’s title and live status', () => {
    expect(by('c').dependencies[0]).toMatchObject({ id: 'a', title: 'a', status: 'completed' });
    expect(by('c').dependencies[1]).toMatchObject({ id: 'b', status: 'not-started' });
  });

  it('waitingOn lists only the unfinished dependencies', () => {
    expect(by('b').waitingOn).toEqual([]); // a is done
    expect(by('c').waitingOn.map((d) => d.id)).toEqual(['b']);
  });

  it('a completed goal is never waiting', () => {
    const [x, y] = build([goal('x', 0), goal('y', 1, { dependsOn: ['x'], statusOverride: 'completed' })], [], []);
    expect(y.waitingOn).toEqual([]);
    expect(x.dependents.map((d) => d.id)).toEqual(['y']);
  });
});

describe('logged time', () => {
  const tree = () =>
    build(
      [goal('g', 0)],
      [sub('a', 'g'), sub('a1', 'g', 'a'), sub('b', 'g', undefined, 1)],
      [task('ta', 'a'), task('ta1', 'a1')],
      PATHS,
      [time('1', 'subgoal', 'a', 30), time('2', 'task', 'ta', 45), time('3', 'task', 'ta1', 60), time('4', 'subgoal', 'a1', 15), time('5', 'subgoal', 'b', 120), time('6', 'task', 'ta', 15)]
    )[0];

  it('puts each task’s own time on the task', () => {
    const a = tree().subGoals[0];
    expect(a.tasks[0].minutes).toBe(60); // 45 + 15
    expect(a.subGoals[0].tasks[0].minutes).toBe(60);
  });

  it('a sub-goal’s ownMinutes is its own entries plus its own tasks, minutes adds the nested ones', () => {
    const [a, b] = tree().subGoals;
    expect(a.ownMinutes).toBe(30 + 60);
    expect(a.subGoals[0].ownMinutes).toBe(60 + 15);
    expect(a.minutes).toBe(90 + 75);
    expect(b.minutes).toBe(120);
  });

  it('rolls up to the goal', () => {
    expect(tree().minutes).toBe(90 + 75 + 120);
  });

  it('is 0 with no entries', () => {
    expect(build([goal('g', 0)], [sub('a', 'g')], [task('t', 'a')])[0].minutes).toBe(0);
  });
});

describe('sub-goal counters in the tree', () => {
  it('a counter feeds progress and status: the book at 150/300 pages and the course at 4/17 steps', () => {
    const [g] = build(
      [goal('g', 0)],
      [sub('book', 'g', undefined, 0, { measure: { done: 150, total: 300, unit: 'pages' } }), sub('course', 'g', undefined, 1, { measure: { done: 4, total: 17, unit: 'steps' } })],
      []
    );
    const [book, course] = g.subGoals;
    expect(book).toMatchObject({ progress: 50, status: 'in-progress' });
    expect(course).toMatchObject({ progress: 24, status: 'in-progress' });
    expect(g.progress).toBe(Math.round(((0.5 + 4 / 17) / 2) * 100));
  });
});

describe('automatic progress counter', () => {
  const tree = () =>
    build(
      [goal('g', 0)],
      [
        sub('course', 'g', undefined, 0, { measure: { done: 11, total: 17, unit: 'steps' } }), // a stale counter next to real tasks
        sub('book', 'g', undefined, 1, { measure: { done: 150, total: 300, unit: 'pages' } }), // a bare leaf: the counter is the progress
        sub('nested', 'g', undefined, 2),
        sub('nested1', 'g', 'nested', 0),
      ],
      [task('t1', 'course', 'completed'), task('t2', 'course', 'completed'), task('t3', 'course'), task('t4', 'course'), task('n1', 'nested1', 'completed')]
    )[0];
  const by = (id: string) => tree().subGoals.find((s) => s.id === id)!;

  it('counts completed tasks across the whole subtree', () => {
    expect(by('course')).toMatchObject({ taskCount: 4, tasksDone: 2 });
    expect(by('nested')).toMatchObject({ taskCount: 1, tasksDone: 1 });
    expect(tree()).toMatchObject({ taskCount: 5, tasksDone: 3 });
  });

  it('follows the tasks, not the counter, once a sub-goal has tasks — and moves when one is completed', () => {
    expect(by('course').progress).toBe(50);
    const g = build(
      [goal('g', 0)],
      [sub('course', 'g', undefined, 0, { measure: { done: 11, total: 17 } })],
      [task('t1', 'course', 'completed'), task('t2', 'course', 'completed'), task('t3', 'course', 'completed'), task('t4', 'course')]
    )[0];
    expect(g.subGoals[0].progress).toBe(75);
  });

  it('a bare leaf still runs on its counter', () => {
    expect(by('book')).toMatchObject({ progress: 50, status: 'in-progress' });
  });

  it('usesMeasure is true only for a counter with nothing beneath it', () => {
    expect(usesMeasure(by('book'))).toBe(true);
    expect(usesMeasure(by('course'))).toBe(false);
    expect(usesMeasure(by('nested'))).toBe(false);
    expect(usesMeasure(tree())).toBe(false);
  });

  it('counterText shows the automatic tasks counter, or the hand-kept one on a leaf, or nothing', () => {
    expect(counterText(by('course'))).toBe('2/4 tasks');
    expect(counterText(by('nested'))).toBe('1/1 task');
    expect(counterText(by('book'))).toBe('150/300 pages');
    expect(counterText(tree())).toBe('3/5 tasks');
    expect(counterText(build([goal('e', 0)], [sub('s', 'e')], [])[0].subGoals[0])).toBeNull();
  });
});

describe('sub-goal dependencies', () => {
  const siblings = () =>
    build(
      [goal('g', 0)],
      [
        sub('a', 'g'),
        sub('b', 'g', undefined, 1, { dependsOn: ['a', 'ghost', 'b'] }),
        sub('c', 'g', undefined, 2, { dependsOn: ['a', 'b'] }),
        sub('a1', 'g', 'a'),
        sub('a2', 'g', 'a', 1, { dependsOn: ['a1', 'b'] }), // b is not a sibling of a2
      ],
      [task('t', 'a', 'completed')]
    )[0];

  it('resolves among siblings only, dropping unknown, self and cross-parent ids', () => {
    const g = siblings();
    const [a, b, c] = g.subGoals;
    expect(b.dependencies.map((d) => d.id)).toEqual(['a']);
    expect(c.dependencies.map((d) => d.id)).toEqual(['a', 'b']);
    expect(a.dependents.map((d) => d.id)).toEqual(['b', 'c']);
    expect(a.subGoals[1].dependencies.map((d) => d.id)).toEqual(['a1']);
  });

  it('waitingOn lists the unfinished dependencies, and a done node is never waiting', () => {
    const [, b, c] = siblings().subGoals;
    expect(b.waitingOn).toEqual([]); // a is completed
    expect(c.waitingOn.map((d) => d.id)).toEqual(['b']);
  });

  it('findSiblings returns the node’s parent’s children', () => {
    const goals = build([goal('g', 0), goal('h', 1)], [sub('a', 'g'), sub('b', 'g', undefined, 1), sub('a1', 'g', 'a'), sub('a2', 'g', 'a', 1), sub('z', 'h')], []);
    const ids = (xs: { id: string }[]) => xs.map((x) => x.id);
    expect(ids(findSiblings(goals, { id: 'b', goalId: 'g' }))).toEqual(['a', 'b']);
    expect(ids(findSiblings(goals, { id: 'a1', goalId: 'g', parentId: 'a' }))).toEqual(['a1', 'a2']);
    expect(ids(findSiblings(goals, { id: 'z', goalId: 'h' }))).toEqual(['z']);
    expect(findSiblings(goals, { id: 'q', goalId: 'nope' })).toEqual([]);
  });
});

describe('ordering by dependencies', () => {
  const ids = (xs: { id: string }[]) => xs.map((x) => x.id);

  it('lists a goal after the goals it depends on on its path — the manual order only decides the rest', () => {
    const out = build(
      [goal('junior', 0), goal('salary', 1, { dependsOn: ['middle', 'azure'] }), goal('middle', 2), goal('azure', 3), goal('other', 4)],
      [],
      []
    );
    expect(ids(out)).toEqual(['junior', 'middle', 'azure', 'salary', 'other']);
  });

  it('re-sorts when a dependency is added or removed, without touching the stored priorities', () => {
    const goals = [goal('a', 0), goal('b', 1), goal('c', 2)];
    expect(ids(build(goals, [], []))).toEqual(['a', 'b', 'c']);
    const withDep = [goal('a', 0, { dependsOn: ['c'] }), goal('b', 1), goal('c', 2)];
    expect(ids(build(withDep, [], []))).toEqual(['b', 'c', 'a']);
    expect(withDep.map((g) => g.priority)).toEqual([0, 1, 2]);
    expect(ids(build(goals, [], []))).toEqual(['a', 'b', 'c']); // dependency gone → the manual order is back
  });

  it('handles each path separately: a dependency on another path’s goal moves nothing', () => {
    const paths: GoalPath[] = [
      { id: 'p', name: 'P', order: 0, createdAt: T },
      { id: 'q', name: 'Q', order: 1, createdAt: T },
    ];
    const out = build(
      [goal('p1', 0), goal('p2', 1, { dependsOn: ['q1'] }), goal('q1', undefined, { pathId: 'q', priority: 0 }), goal('q2', undefined, { pathId: 'q', priority: 1, dependsOn: ['p1'] }), goal('loose', undefined, { createdAt: '2026-02-01' })],
      [],
      [],
      paths
    );
    expect(ids(out)).toEqual(['p1', 'p2', 'q1', 'q2', 'loose']);
  });

  it('keeps unplaced goals out of it', () => {
    const out = build([goal('p1', 0), goal('u1', undefined, { createdAt: '2026-01-02', dependsOn: ['p1'] })], [], []);
    expect(ids(out)).toEqual(['p1', 'u1']);
  });

  it('lists sub-goals after their dependencies too', () => {
    const [g] = build([goal('g', 0)], [sub('a', 'g', undefined, 0, { dependsOn: ['c'] }), sub('b', 'g', undefined, 1), sub('c', 'g', undefined, 2)], []);
    expect(ids(g.subGoals)).toEqual(['b', 'c', 'a']);
  });
});

describe('findNodePath', () => {
  const goals = build([goal('g', 0), goal('h', 1)], [sub('a', 'g'), sub('a1', 'g', 'a'), sub('z', 'h')], []);

  it('returns the root-to-node chain', () => {
    expect(findNodePath(goals, 'a1')!.map((n) => n.id)).toEqual(['g', 'a', 'a1']);
    expect(findNodePath(goals, 'g')!.map((n) => n.id)).toEqual(['g']);
    expect(findNodePath(goals, 'z')!.map((n) => n.id)).toEqual(['h', 'z']);
  });

  it('returns null for an unknown id', () => {
    expect(findNodePath(goals, 'nope')).toBeNull();
  });
});

describe('descendantSubGoalIds', () => {
  it('collects every nested level but not the root or siblings', () => {
    const subs = [sub('a', 'g'), sub('a1', 'g', 'a'), sub('a1x', 'g', 'a1'), sub('a2', 'g', 'a'), sub('b', 'g'), sub('b1', 'g', 'b')];
    expect([...descendantSubGoalIds(subs, 'a')].sort()).toEqual(['a1', 'a1x', 'a2']);
    expect([...descendantSubGoalIds(subs, 'a1x')]).toEqual([]);
  });
});

describe('nextSteps', () => {
  const tree = () =>
    build(
      [goal('g', 0)],
      [sub('a', 'g'), sub('a1', 'g', 'a'), sub('b', 'g', undefined, 1)],
      [
        task('t-done', 'a', 'completed'),
        task('t-a', 'a'),
        { ...task('t-a1', 'a1'), dueDate: '2026-10-20' },
        { ...task('t-a1-soon', 'a1'), dueDate: '2026-10-15' },
        task('t-b-started', 'b', 'in-progress'),
      ]
    )[0];

  it('skips completed tasks, puts started ones first, then earliest due, then tree order', () => {
    const { steps, total } = nextSteps(tree(), 10);
    expect(steps.map((s) => s.task.id)).toEqual(['t-b-started', 't-a1-soon', 't-a1', 't-a']);
    expect(total).toBe(4);
  });

  it('limits the list but still reports the full count', () => {
    const { steps, total } = nextSteps(tree(), 2);
    expect(steps).toHaveLength(2);
    expect(total).toBe(4);
  });

  it('gives each step the sub-goal trail below the node, and works from a sub-goal too', () => {
    const g = tree();
    const trail = (n: Parameters<typeof nextSteps>[0], id: string) => nextSteps(n, 10).steps.find((s) => s.task.id === id)!.trail;
    expect(trail(g, 't-a1')).toEqual(['a', 'a1']);
    const a = g.subGoals[0];
    expect(trail(a, 't-a')).toEqual([]); // the node's own tasks have no trail
    expect(trail(a, 't-a1')).toEqual(['a1']);
    expect(nextSteps(a.subGoals[0], 10).steps.map((s) => s.task.id)).toEqual(['t-a1-soon', 't-a1']);
  });

  it('is empty when there is nothing open', () => {
    expect(nextSteps(build([goal('g', 0)], [], [])[0], 5)).toEqual({ steps: [], total: 0 });
  });
});
