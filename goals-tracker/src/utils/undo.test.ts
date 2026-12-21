import { describe, expect, it } from 'vitest';
import { restoreDeleted, type Slices } from './undo';
import type { Goal, SubGoal, Task, TimeEntry } from '../types';

const T = '2026-01-01T00:00:00.000Z';
const goal = (id: string, extra: Partial<Goal> = {}): Goal => ({ id, title: id, createdAt: T, ...extra });
const sub = (id: string, goalId: string, extra: Partial<SubGoal> = {}): SubGoal => ({ id, goalId, title: id, order: 0, createdAt: T, ...extra });
const task = (id: string, subGoalId: string): Task => ({ id, subGoalId, title: id, status: 'not-started', createdAt: T });
const time = (id: string, targetId: string): TimeEntry => ({ id, kind: 'task', targetId, date: '2026-10-01', minutes: 10, createdAt: T });
const slices = (p: Partial<Slices>): Slices => ({ goals: [], subGoals: [], tasks: [], timeEntries: [], ...p });
const ids = (xs: { id: string }[]) => xs.map((x) => x.id);

describe('restoreDeleted', () => {
  it('puts back exactly what was deleted, in its original place', () => {
    const before = slices({ tasks: [task('a', 's'), task('b', 's'), task('c', 's')], timeEntries: [time('e1', 'b')] });
    const after = slices({ tasks: [task('a', 's'), task('c', 's')], timeEntries: [] });
    const out = restoreDeleted(before, after, after);
    expect(ids(out.tasks)).toEqual(['a', 'b', 'c']);
    expect(ids(out.timeEntries)).toEqual(['e1']);
  });

  it('keeps edits and additions made after the delete', () => {
    const before = slices({ tasks: [task('a', 's'), task('b', 's')] });
    const after = slices({ tasks: [task('a', 's')] });
    const current = slices({ tasks: [{ ...task('a', 's'), title: 'edited' }, task('new', 's')] });
    const out = restoreDeleted(before, after, current);
    expect(out.tasks.map((t) => t.title)).toEqual(['edited', 'b', 'new']);
  });

  it('does not resurrect something that was removed again afterwards', () => {
    const before = slices({ tasks: [task('a', 's'), task('b', 's')] });
    const after = slices({ tasks: [task('a', 's'), task('b', 's')] }); // this delete touched neither
    const current = slices({ tasks: [task('a', 's')] }); // b was deleted separately later
    expect(ids(restoreDeleted(before, after, current).tasks)).toEqual(['a']);
  });

  it('restores the dependency links the delete stripped from other goals', () => {
    const before = slices({ goals: [goal('a'), goal('b', { dependsOn: ['a'] }), goal('c', { dependsOn: ['a', 'b'] })] });
    const after = slices({ goals: [goal('b'), goal('c', { dependsOn: ['b'] })] }); // a deleted; links removed
    const out = restoreDeleted(before, after, after);
    expect(ids(out.goals)).toEqual(['a', 'b', 'c']);
    expect(out.goals.find((g) => g.id === 'b')!.dependsOn).toEqual(['a']);
    expect(out.goals.find((g) => g.id === 'c')!.dependsOn).toEqual(['a', 'b']);
  });

  it('leaves a link alone if it was edited after the delete', () => {
    const before = slices({ subGoals: [sub('a', 'g'), sub('b', 'g', { dependsOn: ['a'] })] });
    const after = slices({ subGoals: [sub('b', 'g')] });
    const current = slices({ subGoals: [sub('b', 'g', { dependsOn: ['z'] })] });
    expect(restoreDeleted(before, after, current).subGoals.find((s) => s.id === 'b')!.dependsOn).toEqual(['z']);
  });

  it('restores a whole subtree: sub-goals, their tasks and their time', () => {
    const before = slices({
      subGoals: [sub('s1', 'g'), sub('s1a', 'g', { parentId: 's1' }), sub('keep', 'g')],
      tasks: [task('t1', 's1'), task('t1a', 's1a'), task('tk', 'keep')],
      timeEntries: [time('e1', 't1a'), time('ek', 'tk')],
    });
    const after = slices({ subGoals: [sub('keep', 'g')], tasks: [task('tk', 'keep')], timeEntries: [time('ek', 'tk')] });
    const out = restoreDeleted(before, after, after);
    expect(ids(out.subGoals)).toEqual(['s1', 's1a', 'keep']);
    expect(ids(out.tasks)).toEqual(['t1', 't1a', 'tk']);
    expect(ids(out.timeEntries)).toEqual(['e1', 'ek']);
  });
});
