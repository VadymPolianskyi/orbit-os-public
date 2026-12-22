// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../utils/attachmentFiles', () => ({ deleteAttachmentBlob: vi.fn(() => Promise.resolve()) }));

import { GOAL_STORE_VERSION, migrateGoalStore, useGoalStore } from './goalStore';
import { useHabitStore } from './habitStore';
import { deleteAttachmentBlob } from '../utils/attachmentFiles';
import type { Goal, GoalPath, Habit, SubGoal, Task, TimeEntry } from '../types';

const goal = (id: string, priority?: number, extra: Partial<Goal> = {}): Goal => ({
  id,
  title: `Goal ${id}`,
  createdAt: '2026-01-01T00:00:00.000Z',
  ...(priority !== undefined ? { priority, pathId: 'p' } : {}),
  ...extra,
});
const path = (id: string, order = 0): GoalPath => ({ id, name: `Path ${id}`, order, createdAt: '2026-01-01T00:00:00.000Z' });
const sub = (id: string, goalId: string, order: number, parentId?: string): SubGoal => ({
  id,
  goalId,
  title: `Sub ${id}`,
  order,
  createdAt: '2026-01-01T00:00:00.000Z',
  ...(parentId ? { parentId } : {}),
});
const task = (id: string, subGoalId: string, status: Task['status'] = 'not-started'): Task => ({
  id,
  subGoalId,
  title: `Task ${id}`,
  status,
  createdAt: '2026-01-01T00:00:00.000Z',
});
const habit = (id: string, linkedGoalId?: string): Habit => ({
  id,
  name: id,
  type: 'do',
  emoji: 'x',
  color: '#000',
  created: '2026-01-01',
  linkedGoalId,
});

const initialGoals = useGoalStore.getState();
const initialHabits = useHabitStore.getState();

beforeEach(() => {
  localStorage.clear();
  useGoalStore.setState({ ...initialGoals, paths: [path('p')], goals: [], subGoals: [], tasks: [], timeEntries: [] }, true);
  useHabitStore.setState({ ...initialHabits, habits: [], logs: {} }, true);
  vi.mocked(deleteAttachmentBlob).mockClear();
});

describe('reorderGoals', () => {
  it('keeps unplaced goals (and their sub-goals/tasks) when only placed ids are passed — G1 regression', () => {
    useGoalStore.setState({
      goals: [goal('a', 0), goal('b', 1), goal('u1'), goal('u2')],
      subGoals: [sub('s1', 'u1', 0)],
      tasks: [task('t1', 's1')],
    });

    useGoalStore.getState().reorderGoals(['b', 'a']);

    const { goals, subGoals, tasks } = useGoalStore.getState();
    expect(goals.map((g) => g.id).sort()).toEqual(['a', 'b', 'u1', 'u2']);
    expect(goals.find((g) => g.id === 'b')!.priority).toBe(0);
    expect(goals.find((g) => g.id === 'a')!.priority).toBe(1);
    expect(goals.find((g) => g.id === 'u1')!.priority).toBeUndefined();
    expect(goals.find((g) => g.id === 'u2')).toEqual(goal('u2'));
    expect(subGoals).toHaveLength(1);
    expect(tasks).toHaveLength(1);
  });

  it('leaves goals not in the list completely unchanged', () => {
    const untouched = goal('c', 5, { title: 'keep me', tags: ['x'] });
    useGoalStore.setState({ goals: [goal('a', 0), goal('b', 1), untouched] });
    useGoalStore.getState().reorderGoals(['b', 'a']);
    expect(useGoalStore.getState().goals.find((g) => g.id === 'c')).toBe(untouched);
  });
});

describe('placeOnPath / removeFromPath', () => {
  it('puts the goal last on that path', () => {
    useGoalStore.setState({ goals: [goal('a', 0), goal('b', 4), goal('u')] });
    useGoalStore.getState().placeOnPath('u', 'p');
    expect(useGoalStore.getState().goals.find((g) => g.id === 'u')).toMatchObject({ pathId: 'p', priority: 5 });
  });

  it('numbers each path separately', () => {
    useGoalStore.setState({ paths: [path('p'), path('q', 1)], goals: [goal('a', 0), goal('b', 4), goal('u')] });
    useGoalStore.getState().placeOnPath('u', 'q');
    expect(useGoalStore.getState().goals.find((g) => g.id === 'u')).toMatchObject({ pathId: 'q', priority: 0 });
  });

  it('moves a placed goal to another path, last, ignoring its own old priority', () => {
    useGoalStore.setState({ paths: [path('p'), path('q', 1)], goals: [goal('a', 9), goal('x', 2, { pathId: 'q' })] });
    useGoalStore.getState().placeOnPath('a', 'q');
    expect(useGoalStore.getState().goals.find((g) => g.id === 'a')).toMatchObject({ pathId: 'q', priority: 3 });
  });

  it('assigns 0 when the path is empty, leaving other goals unplaced', () => {
    useGoalStore.setState({ goals: [goal('u'), goal('v')] });
    useGoalStore.getState().placeOnPath('v', 'p');
    const { goals } = useGoalStore.getState();
    expect(goals.find((g) => g.id === 'v')).toMatchObject({ pathId: 'p', priority: 0 });
    expect(goals.find((g) => g.id === 'u')!.pathId).toBeUndefined();
  });

  it('ignores a path that does not exist', () => {
    useGoalStore.setState({ goals: [goal('u')] });
    useGoalStore.getState().placeOnPath('u', 'nope');
    expect(useGoalStore.getState().goals[0].pathId).toBeUndefined();
  });

  it('removeFromPath clears both pathId and priority', () => {
    useGoalStore.setState({ goals: [goal('a', 0)] });
    useGoalStore.getState().removeFromPath('a');
    const [g] = useGoalStore.getState().goals;
    expect(g.priority).toBeUndefined();
    expect(g.pathId).toBeUndefined();
  });

  it('addGoal creates an unplaced goal and returns its id', () => {
    const id = useGoalStore.getState().addGoal({ title: 'New' });
    const [g] = useGoalStore.getState().goals;
    expect(g.id).toBe(id);
    expect(g.title).toBe('New');
    expect(g.priority).toBeUndefined();
    expect(g.pathId).toBeUndefined();
  });
});

describe('paths', () => {
  it('addPath numbers tabs in order and returns the id', () => {
    useGoalStore.setState({ paths: [] });
    const { addPath } = useGoalStore.getState();
    const a = addPath({ name: 'Work', icon: '💼' });
    const b = addPath({ name: 'Sport' });
    const paths = useGoalStore.getState().paths;
    expect(paths.map((p) => [p.id, p.name, p.order])).toEqual([[a, 'Work', 0], [b, 'Sport', 1]]);
    expect(paths[0].icon).toBe('💼');
  });

  it('updatePath renames without touching others', () => {
    useGoalStore.setState({ paths: [path('p'), path('q', 1)] });
    useGoalStore.getState().updatePath('q', { name: 'Renamed', icon: '🏃' });
    const paths = useGoalStore.getState().paths;
    expect(paths.find((p) => p.id === 'q')).toMatchObject({ name: 'Renamed', icon: '🏃' });
    expect(paths.find((p) => p.id === 'p')).toEqual(path('p'));
  });

  it('deletePath sends its goals back to unplaced but keeps them, their sub-goals and other paths’ goals', () => {
    useGoalStore.setState({
      paths: [path('p'), path('q', 1)],
      goals: [goal('a', 0), goal('b', 1), goal('c', 0, { pathId: 'q' }), goal('u')],
      subGoals: [sub('s', 'a', 0)],
    });
    useGoalStore.getState().deletePath('p');
    const { paths, goals, subGoals } = useGoalStore.getState();
    expect(paths.map((p) => p.id)).toEqual(['q']);
    expect(goals.map((g) => g.id).sort()).toEqual(['a', 'b', 'c', 'u']);
    for (const id of ['a', 'b']) expect(goals.find((g) => g.id === id)).toMatchObject({ pathId: undefined, priority: undefined });
    expect(goals.find((g) => g.id === 'c')).toMatchObject({ pathId: 'q', priority: 0 });
    expect(subGoals).toHaveLength(1);
  });
});

describe('deleteGoal', () => {
  it('cascades to its sub-goals and tasks, unlinks habits, and deletes file blobs', () => {
    useGoalStore.setState({
      goals: [
        goal('a', 0, {
          attachments: [
            { id: 'f1', name: 'f', kind: 'file', addedAt: '' },
            { id: 'l1', name: 'l', kind: 'link', url: 'https://x', addedAt: '' },
          ],
        }),
        goal('b', 1),
      ],
      subGoals: [sub('sa1', 'a', 0), sub('sa2', 'a', 1), sub('sb1', 'b', 0)],
      tasks: [task('ta1', 'sa1'), task('ta2', 'sa2'), task('tb1', 'sb1')],
    });
    useHabitStore.setState({ habits: [habit('h1', 'a'), habit('h2', 'b'), habit('h3')] });

    useGoalStore.getState().deleteGoal('a');

    const { goals, subGoals, tasks } = useGoalStore.getState();
    expect(goals.map((g) => g.id)).toEqual(['b']);
    expect(subGoals.map((s) => s.id)).toEqual(['sb1']);
    expect(tasks.map((t) => t.id)).toEqual(['tb1']);
    const habits = useHabitStore.getState().habits;
    expect(habits.find((h) => h.id === 'h1')!.linkedGoalId).toBeUndefined();
    expect(habits.find((h) => h.id === 'h2')!.linkedGoalId).toBe('b');
    expect(deleteAttachmentBlob).toHaveBeenCalledTimes(1);
    expect(deleteAttachmentBlob).toHaveBeenCalledWith('f1');
  });
});

describe('addSubGoal', () => {
  it('nests under a parent sub-goal and numbers siblings per parent', () => {
    useGoalStore.setState({ goals: [goal('a', 0)] });
    const { addSubGoal } = useGoalStore.getState();
    const s1 = addSubGoal('a', { title: 'one' });
    const s2 = addSubGoal('a', { title: 'two' });
    const n1 = addSubGoal('a', { title: 'nested 1', parentId: s1 });
    const n2 = addSubGoal('a', { title: 'nested 2', parentId: s1 });
    const byId = new Map(useGoalStore.getState().subGoals.map((s) => [s.id, s]));
    expect([byId.get(s1)!.order, byId.get(s2)!.order]).toEqual([0, 1]);
    expect([byId.get(n1)!.order, byId.get(n2)!.order]).toEqual([0, 1]);
    expect(byId.get(n1)).toMatchObject({ goalId: 'a', parentId: s1 });
    expect(byId.get(s1)!.parentId).toBeUndefined();
  });

  it('stores the extra fields it is given', () => {
    useGoalStore.setState({ goals: [goal('a', 0)] });
    const id = useGoalStore.getState().addSubGoal('a', { title: 'x', description: 'd', tags: ['t'], importance: 'high' });
    expect(useGoalStore.getState().subGoals.find((s) => s.id === id)).toMatchObject({ description: 'd', tags: ['t'], importance: 'high' });
  });
});

describe('deleteSubGoal', () => {
  it('cascades to every nested sub-goal and all their tasks, leaving siblings and other goals alone', () => {
    useGoalStore.setState({
      subGoals: [sub('s1', 'a', 0), sub('s1a', 'a', 0, 's1'), sub('s1a1', 'a', 0, 's1a'), sub('s2', 'a', 1), sub('x', 'b', 0)],
      tasks: [task('t1', 's1'), task('t2', 's1a'), task('t3', 's1a1'), task('t4', 's2'), task('t5', 'x')],
    });
    useGoalStore.getState().deleteSubGoal('s1');
    const { subGoals, tasks } = useGoalStore.getState();
    expect(subGoals.map((s) => s.id).sort()).toEqual(['s2', 'x']);
    expect(tasks.map((t) => t.id).sort()).toEqual(['t4', 't5']);
  });

  it('deleting a nested one leaves its ancestors', () => {
    useGoalStore.setState({ subGoals: [sub('s1', 'a', 0), sub('s1a', 'a', 0, 's1'), sub('s1b', 'a', 1, 's1')], tasks: [] });
    useGoalStore.getState().deleteSubGoal('s1a');
    expect(useGoalStore.getState().subGoals.map((s) => s.id)).toEqual(['s1', 's1b']);
  });
});

describe('deleting a goal others depend on', () => {
  it('removes it from their dependsOn, dropping the field when it empties', () => {
    useGoalStore.setState({
      goals: [goal('a', 0), goal('b', 1, { dependsOn: ['a'] }), goal('c', 2, { dependsOn: ['a', 'b'] }), goal('d', 3, { dependsOn: ['b'] })],
    });
    useGoalStore.getState().deleteGoal('a');
    const goals = useGoalStore.getState().goals;
    expect(goals.find((g) => g.id === 'b')!.dependsOn).toBeUndefined();
    expect(goals.find((g) => g.id === 'c')!.dependsOn).toEqual(['b']);
    expect(goals.find((g) => g.id === 'd')!.dependsOn).toEqual(['b']);
  });
});

describe('deleteGoal with nested sub-goals', () => {
  it('removes the whole tree and its tasks', () => {
    useGoalStore.setState({
      goals: [goal('a', 0), goal('b', 1)],
      subGoals: [sub('s1', 'a', 0), sub('s1a', 'a', 0, 's1'), sub('x', 'b', 0)],
      tasks: [task('t1', 's1a'), task('t2', 'x')],
    });
    useGoalStore.getState().deleteGoal('a');
    const { subGoals, tasks } = useGoalStore.getState();
    expect(subGoals.map((s) => s.id)).toEqual(['x']);
    expect(tasks.map((t) => t.id)).toEqual(['t2']);
  });
});

describe('reorderSubGoals', () => {
  it('renumbers only the given siblings and keeps every other sub-goal, nested ones included', () => {
    useGoalStore.setState({
      subGoals: [sub('s1', 'a', 0), sub('s2', 'a', 1), sub('s3', 'a', 2), sub('s1a', 'a', 0, 's1'), sub('x', 'b', 0)],
    });
    useGoalStore.getState().reorderSubGoals(['s3', 's1', 's2']);
    const byId = new Map(useGoalStore.getState().subGoals.map((s) => [s.id, s]));
    expect(byId.get('s3')!.order).toBe(0);
    expect(byId.get('s1')!.order).toBe(1);
    expect(byId.get('s2')!.order).toBe(2);
    expect(byId.get('s1a')).toEqual(sub('s1a', 'a', 0, 's1'));
    expect(byId.get('x')).toEqual(sub('x', 'b', 0));
    expect(byId.size).toBe(5);
  });
});

const entry = (id: string, kind: TimeEntry['kind'], targetId: string, minutes = 30): TimeEntry => ({
  id,
  kind,
  targetId,
  date: '2026-10-01',
  minutes,
  createdAt: '2026-10-01T00:00:00.000Z',
});

describe('time entries', () => {
  it('addTimeEntry stores the day, minutes and note; deleteTimeEntry removes just that one', () => {
    const { addTimeEntry } = useGoalStore.getState();
    addTimeEntry({ kind: 'task', targetId: 't1', date: '2026-10-12', minutes: 90, note: 'ch. 3' });
    addTimeEntry({ kind: 'subgoal', targetId: 's1', date: '2026-10-13', minutes: 20 });
    const [a, b] = useGoalStore.getState().timeEntries;
    expect(a).toMatchObject({ kind: 'task', targetId: 't1', date: '2026-10-12', minutes: 90, note: 'ch. 3' });
    expect(a.id).not.toBe(b.id);
    useGoalStore.getState().deleteTimeEntry(a.id);
    expect(useGoalStore.getState().timeEntries.map((e) => e.id)).toEqual([b.id]);
  });

  const world = () =>
    useGoalStore.setState({
      goals: [goal('a', 0), goal('b', 1)],
      subGoals: [sub('s1', 'a', 0), sub('s1a', 'a', 0, 's1'), sub('s2', 'a', 1), sub('x', 'b', 0)],
      tasks: [task('t1', 's1'), task('t1a', 's1a'), task('t2', 's2'), task('tx', 'x')],
      timeEntries: [entry('e-s1', 'subgoal', 's1'), entry('e-t1', 'task', 't1'), entry('e-s1a', 'subgoal', 's1a'), entry('e-t1a', 'task', 't1a'), entry('e-s2', 'subgoal', 's2'), entry('e-t2', 'task', 't2'), entry('e-x', 'subgoal', 'x'), entry('e-tx', 'task', 'tx')],
    });
  const left = () => useGoalStore.getState().timeEntries.map((e) => e.id).sort();

  it('deleting a task drops only its time', () => {
    world();
    useGoalStore.getState().deleteTask('t1');
    expect(left()).not.toContain('e-t1');
    expect(left()).toHaveLength(7);
  });

  it('deleting a sub-goal drops its time, its tasks’ and its nested sub-goals’ — nothing else', () => {
    world();
    useGoalStore.getState().deleteSubGoal('s1');
    expect(left()).toEqual(['e-s2', 'e-t2', 'e-tx', 'e-x']);
  });

  it('deleting a goal drops all time under it', () => {
    world();
    useGoalStore.getState().deleteGoal('a');
    expect(left()).toEqual(['e-tx', 'e-x']);
  });
});

describe('setPathOffsets', () => {
  it('changes the hand-placed position of just the given goals', () => {
    useGoalStore.setState({
      goals: [goal('a', 0, { pathOffset: { fx: 0.1, dy: 20 } }), goal('b', 1, { pathOffset: { fx: -0.2, dy: 5 } }), goal('c', 2)],
    });
    useGoalStore.getState().setPathOffsets(new Map([['a', undefined], ['c', undefined]]));
    const goals = useGoalStore.getState().goals;
    expect(goals.find((g) => g.id === 'a')!.pathOffset).toBeUndefined();
    expect(goals.find((g) => g.id === 'b')!.pathOffset).toEqual({ fx: -0.2, dy: 5 });
    expect(goals.find((g) => g.id === 'c')).toEqual(goal('c', 2));
  });
});

describe('setFlowOffsets', () => {
  it('changes the hand-placed position of just the given sub-goals', () => {
    useGoalStore.setState({
      subGoals: [
        { ...sub('a', 'g', 0), flowOffset: { dx: 5, dy: 6, o: 'h' as const } },
        { ...sub('b', 'g', 1), flowOffset: { dx: 7, dy: 8, o: 'h' as const } },
        sub('c', 'g', 2),
      ],
    });
    useGoalStore.getState().setFlowOffsets(new Map([['a', undefined], ['c', undefined]]));
    const subs = useGoalStore.getState().subGoals;
    expect(subs.find((s) => s.id === 'a')!.flowOffset).toBeUndefined();
    expect(subs.find((s) => s.id === 'b')!.flowOffset).toEqual({ dx: 7, dy: 8, o: 'h' });
    expect(subs.find((s) => s.id === 'c')).toEqual(sub('c', 'g', 2));
  });
});

describe('sub-goal dependencies', () => {
  it('deleting a sub-goal removes it from its siblings’ dependsOn, dropping the field when empty', () => {
    useGoalStore.setState({
      goals: [goal('a', 0)],
      subGoals: [{ ...sub('s1', 'a', 0) }, { ...sub('s2', 'a', 1), dependsOn: ['s1'] }, { ...sub('s3', 'a', 2), dependsOn: ['s1', 's2'] }],
    });
    useGoalStore.getState().deleteSubGoal('s1');
    const subs = useGoalStore.getState().subGoals;
    expect(subs.find((s) => s.id === 's2')!.dependsOn).toBeUndefined();
    expect(subs.find((s) => s.id === 's3')!.dependsOn).toEqual(['s2']);
  });
});

describe('cycleTaskStatus', () => {
  it('cycles not-started -> in-progress -> completed -> not-started, stamping completedAt', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-09-22T12:00:00Z'));
    useGoalStore.setState({ tasks: [task('t', 's'), task('other', 's')] });
    const cycle = () => useGoalStore.getState().cycleTaskStatus('t');
    const get = () => useGoalStore.getState().tasks.find((t) => t.id === 't')!;

    cycle();
    expect(get().status).toBe('in-progress');
    expect(get().completedAt).toBeUndefined();
    cycle();
    expect(get().status).toBe('completed');
    expect(get().completedAt).toBe('2026-09-22T12:00:00.000Z');
    cycle();
    expect(get().status).toBe('not-started');
    expect(get().completedAt).toBeUndefined();
    expect(useGoalStore.getState().tasks.find((t) => t.id === 'other')!.status).toBe('not-started');
    vi.useRealTimers();
  });
});

describe('persist migrate', () => {
  it('is wired up and leaves current-version state alone', () => {
    const opts = useGoalStore.persist.getOptions();
    expect(opts.version).toBe(GOAL_STORE_VERSION);
    const persisted = { goals: [goal('a')], subGoals: [], tasks: [] };
    expect(opts.migrate!(persisted, GOAL_STORE_VERSION)).toBe(persisted);
    expect(migrateGoalStore(persisted, GOAL_STORE_VERSION)).toBe(persisted);
  });

  it('v1 → v2 puts already-placed goals on an explicit "Main" path and leaves unplaced ones', () => {
    const v1 = { goals: [{ id: 'a', title: 'A', createdAt: '', priority: 0 }, { id: 'b', title: 'B', createdAt: '', priority: 1 }, { id: 'u', title: 'U', createdAt: '' }], subGoals: [], tasks: [] };
    const out = migrateGoalStore(v1, 1) as { goals: Goal[]; paths: GoalPath[] };
    expect(out.paths).toHaveLength(1);
    expect(out.paths[0].name).toBe('Main');
    const main = out.paths[0].id;
    expect(out.goals.find((g) => g.id === 'a')).toMatchObject({ pathId: main, priority: 0 });
    expect(out.goals.find((g) => g.id === 'b')).toMatchObject({ pathId: main, priority: 1 });
    expect(out.goals.find((g) => g.id === 'u')!.pathId).toBeUndefined();
  });

  it('v1 → v2 adds no path when nothing was placed', () => {
    const v1 = { goals: [{ id: 'u', title: 'U', createdAt: '' }], subGoals: [], tasks: [] };
    expect((migrateGoalStore(v1, 1) as { paths: GoalPath[] }).paths).toEqual([]);
  });
});

describe('convertGoalToSubGoal', () => {
  const convert = (id: string, target: { goalId: string; subGoalId?: string }) => useGoalStore.getState().convertGoalToSubGoal(id, target);
  const world = () =>
    useGoalStore.setState({
      goals: [
        goal('a', 0, { title: 'Moving', description: 'd', tags: ['t'], importance: 'high', statusOverride: 'in-progress', targetDate: '2026-12-01', icon: '🚀', color: '#fff', dependsOn: ['b'], pathOffset: { fx: 0.1, dy: 3 }, attachments: [{ id: 'f1', name: 'f', kind: 'file', addedAt: '' }, { id: 'l1', name: 'l', kind: 'link', url: 'https://x', addedAt: '' }] }),
        goal('b', 1),
        goal('c', 2, { dependsOn: ['a', 'b'] }),
        goal('d', 3, { dependsOn: ['a'] }),
      ],
      subGoals: [sub('a1', 'a', 0), sub('a1x', 'a', 0, 'a1'), sub('a2', 'a', 1, undefined), sub('b1', 'b', 0), sub('b2', 'b', 1), sub('b1x', 'b', 0, 'b1')],
      tasks: [task('t1', 'a1'), task('t2', 'a1x'), task('tb', 'b1')],
      timeEntries: [entry('e1', 'task', 't1'), entry('e2', 'subgoal', 'a2')],
    });

  it('moves the goal under another goal as its last sub-goal, carrying its fields over', () => {
    world();
    expect(convert('a', { goalId: 'b' })).toBe(true);
    const { goals, subGoals } = useGoalStore.getState();
    expect(goals.map((g) => g.id)).toEqual(['b', 'c', 'd']);
    const moved = subGoals.find((s) => s.id === 'a')!;
    expect(moved).toMatchObject({ goalId: 'b', title: 'Moving', description: 'd', tags: ['t'], importance: 'high', statusOverride: 'in-progress', targetDate: '2026-12-01', icon: '🚀', color: '#fff', order: 2 });
    expect(moved.parentId).toBeUndefined();
    expect(moved).not.toHaveProperty('dependsOn');
    expect(moved).not.toHaveProperty('pathOffset');
  });

  it('brings its whole subtree: top-level sub-goals now sit under it, deeper ones keep their parents, all re-rooted', () => {
    world();
    convert('a', { goalId: 'b' });
    const by = (id: string) => useGoalStore.getState().subGoals.find((s) => s.id === id)!;
    expect(by('a1')).toMatchObject({ goalId: 'b', parentId: 'a' });
    expect(by('a2')).toMatchObject({ goalId: 'b', parentId: 'a' });
    expect(by('a1x')).toMatchObject({ goalId: 'b', parentId: 'a1' });
    expect(by('b1')).toMatchObject({ goalId: 'b' }); // the target's own sub-goals are untouched
    expect(by('b1').parentId).toBeUndefined();
    expect(useGoalStore.getState().subGoals).toHaveLength(7);
  });

  it('can go under a sub-goal, nesting inside it', () => {
    world();
    expect(convert('a', { goalId: 'b', subGoalId: 'b1' })).toBe(true);
    const by = (id: string) => useGoalStore.getState().subGoals.find((s) => s.id === id)!;
    expect(by('a')).toMatchObject({ goalId: 'b', parentId: 'b1', order: 1 }); // after b1x
    expect(by('a1')).toMatchObject({ goalId: 'b', parentId: 'a' });
  });

  it('keeps tasks and logged time exactly as they were', () => {
    world();
    convert('a', { goalId: 'b' });
    const { tasks, timeEntries } = useGoalStore.getState();
    expect(tasks.map((t) => [t.id, t.subGoalId])).toEqual([['t1', 'a1'], ['t2', 'a1x'], ['tb', 'b1']]);
    expect(timeEntries.map((e) => e.id)).toEqual(['e1', 'e2']);
  });

  it('stops other goals waiting on it', () => {
    world();
    convert('a', { goalId: 'b' });
    const goals = useGoalStore.getState().goals;
    expect(goals.find((g) => g.id === 'c')!.dependsOn).toEqual(['b']);
    expect(goals.find((g) => g.id === 'd')!.dependsOn).toBeUndefined();
  });

  it('re-links its habits to the goal it moved into, and removes its attached files', () => {
    world();
    useHabitStore.setState({ habits: [habit('h1', 'a'), habit('h2', 'b'), habit('h3', 'c')] });
    convert('a', { goalId: 'b' });
    const by = (id: string) => useHabitStore.getState().habits.find((h) => h.id === id)!;
    expect(by('h1').linkedGoalId).toBe('b');
    expect(by('h3').linkedGoalId).toBe('c');
    expect(deleteAttachmentBlob).toHaveBeenCalledTimes(1);
    expect(deleteAttachmentBlob).toHaveBeenCalledWith('f1');
  });

  it('refuses to move a goal into itself, into a missing goal, or under a sub-goal of another goal', () => {
    world();
    const before = useGoalStore.getState();
    expect(convert('a', { goalId: 'a' })).toBe(false);
    expect(convert('a', { goalId: 'nope' })).toBe(false);
    expect(convert('nope', { goalId: 'b' })).toBe(false);
    expect(convert('a', { goalId: 'b', subGoalId: 'a1' })).toBe(false); // a1 belongs to the goal being moved
    expect(convert('a', { goalId: 'c', subGoalId: 'b1' })).toBe(false); // b1 is not under c
    expect(useGoalStore.getState().goals).toBe(before.goals);
    expect(useGoalStore.getState().subGoals).toBe(before.subGoals);
  });
});
