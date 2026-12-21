import { describe, expect, it } from 'vitest';
import { deriveStatus, formatMeasure, measureFraction, measureStatus, rollup, type Rollup } from './progress';
import type { Status } from '../types';

const leaf = (...statuses: Status[]) => rollup(undefined, statuses, []);
const withChildren = (children: Rollup[], own: Status[] = [], override?: Status) => rollup(override, own, children);

describe('deriveStatus', () => {
  it('handles empty, mixed and complete lists', () => {
    expect(deriveStatus([])).toBe('not-started');
    expect(deriveStatus(['not-started', 'not-started'])).toBe('not-started');
    expect(deriveStatus(['in-progress', 'not-started'])).toBe('in-progress');
    expect(deriveStatus(['completed', 'not-started'])).toBe('in-progress');
    expect(deriveStatus(['completed', 'completed'])).toBe('completed');
  });
});

describe('rollup of a node with only its own tasks', () => {
  it('handles empty, partial and complete task lists', () => {
    expect(leaf()).toMatchObject({ progress: 0, status: 'not-started', counts: false });
    expect(leaf('completed', 'not-started', 'in-progress')).toMatchObject({ progress: 33, status: 'in-progress', counts: true });
    expect(leaf('completed')).toMatchObject({ progress: 100, status: 'completed' });
  });
});

describe('rollup across nested children', () => {
  it('is weighted by task count, not by child average', () => {
    const a = leaf('completed');
    const b = leaf('not-started', 'not-started', 'not-started');
    // child average would be 50%; task-weighted is 1/4
    expect(withChildren([a, b]).progress).toBe(25);
  });

  it('excludes untouched empty children from numbers and status — G2 regression', () => {
    const r = withChildren([leaf('completed'), leaf()]);
    expect(r.progress).toBe(100);
    expect(r.status).toBe('completed');
    expect(withChildren([]).status).toBe('not-started');
    expect(withChildren([leaf(), leaf()])).toMatchObject({ progress: 0, status: 'not-started', counts: false });
  });

  it('aggregates child statuses', () => {
    expect(withChildren([leaf('not-started'), leaf('not-started')]).status).toBe('not-started');
    expect(withChildren([leaf('completed'), leaf('not-started')]).status).toBe('in-progress');
    expect(withChildren([leaf('completed'), leaf('completed')]).status).toBe('completed');
  });

  it('mixes a node’s own tasks with its children', () => {
    const r = withChildren([leaf('completed', 'completed')], ['not-started', 'not-started']);
    expect(r.progress).toBe(50);
    expect(r.status).toBe('in-progress');
  });

  it('rolls up through several levels', () => {
    const deep = withChildren([withChildren([leaf('completed', 'not-started')])]);
    expect(deep.progress).toBe(50);
    expect(deep.status).toBe('in-progress');
    expect(withChildren([withChildren([leaf('completed')])]).status).toBe('completed');
  });
});

describe('manual override', () => {
  it('wins for the status, but leaves task progress alone when there are tasks', () => {
    const r = rollup('completed', ['not-started'], []);
    expect(r.status).toBe('completed');
    expect(r.progress).toBe(0);
  });

  it('is the only way to close an empty leaf, which then counts as one finished unit', () => {
    const closed = rollup('completed', [], []);
    expect(closed).toMatchObject({ status: 'completed', progress: 100, done: 1, total: 1, counts: true });
    // …and feeds its parent: one closed empty child out of two -> 50%
    expect(withChildren([closed, leaf('not-started')]).progress).toBe(50);
  });

  it('a non-completed override on an empty node sets the status but adds no units', () => {
    const started = rollup('in-progress', [], []);
    expect(started).toMatchObject({ status: 'in-progress', progress: 0, total: 0, counts: true });
    expect(withChildren([started]).status).toBe('in-progress');
    expect(withChildren([rollup('not-started', [], []), leaf('completed')]).status).toBe('in-progress');
  });
});

describe('formatMeasure', () => {
  it('reads naturally for pages, steps and percents', () => {
    expect(formatMeasure({ done: 150, total: 300, unit: 'pages' })).toBe('150/300 pages');
    expect(formatMeasure({ done: 4, total: 17, unit: 'steps' })).toBe('4/17 steps');
    expect(formatMeasure({ done: 50, total: 100, unit: '%' })).toBe('50%');
    expect(formatMeasure({ done: 50, total: 200, unit: '%' })).toBe('50/200 %');
    expect(formatMeasure({ done: 3, total: 9 })).toBe('3/9');
  });
});

describe('measure counters', () => {
  const m = (done: number, total: number) => ({ done, total, unit: 'pages' });

  it('measureFraction clamps and rejects unusable counters', () => {
    expect(measureFraction(m(150, 300))).toBe(0.5);
    expect(measureFraction(m(400, 300))).toBe(1);
    expect(measureFraction(m(-5, 300))).toBe(0);
    expect(measureFraction(m(1, 0))).toBeNull();
    expect(measureFraction(undefined)).toBeNull();
    expect(measureFraction(m(Number.NaN, 10))).toBeNull();
  });

  it('measureStatus follows the counter', () => {
    expect(measureStatus(m(0, 10))).toBe('not-started');
    expect(measureStatus(m(3, 10))).toBe('in-progress');
    expect(measureStatus(m(10, 10))).toBe('completed');
    expect(measureStatus(undefined)).toBeNull();
  });

  it('a counter alone is one unit worth its fraction: 150/300 pages is 50%', () => {
    expect(rollup(undefined, [], [], m(150, 300))).toMatchObject({ progress: 50, status: 'in-progress', done: 0.5, total: 1, counts: true });
    expect(rollup(undefined, [], [], m(0, 300))).toMatchObject({ progress: 0, status: 'not-started', counts: true });
    expect(rollup(undefined, [], [], m(300, 300))).toMatchObject({ progress: 100, status: 'completed' });
  });

  it('an unusable counter is ignored', () => {
    expect(rollup(undefined, [], [], m(5, 0))).toMatchObject({ progress: 0, total: 0, counts: false });
  });

  it('mixes with sibling sub-goals so the book (50%) and the course (4/17 steps) both count', () => {
    const book = rollup(undefined, [], [], m(150, 300));
    const course = rollup(undefined, [], [], { done: 4, total: 17, unit: 'steps' });
    const goal = rollup(undefined, [], [book, course]);
    expect(goal.progress).toBe(Math.round(((0.5 + 4 / 17) / 2) * 100)); // 37
    expect(goal.status).toBe('in-progress');
  });

  it('is ignored once the node has tasks — progress follows the tasks, automatically', () => {
    const r = rollup(undefined, ['completed', 'not-started'], [], m(1, 100));
    expect(r).toMatchObject({ total: 2, progress: 50, status: 'in-progress' });
    expect(rollup(undefined, ['not-started'], [], m(100, 100))).toMatchObject({ progress: 0, status: 'not-started' });
  });

  it('is ignored once there are sub-goals that count, too', () => {
    const child = rollup(undefined, ['completed', 'not-started', 'not-started', 'not-started'], []);
    expect(rollup(undefined, [], [child], m(300, 300))).toMatchObject({ progress: 25 });
  });

  it('still counts when the only sub-goals beneath it are empty ones that count nothing', () => {
    const emptyChild = rollup(undefined, [], []);
    expect(rollup(undefined, [], [emptyChild], m(150, 300))).toMatchObject({ progress: 50 });
  });

  it('an override still wins for the status', () => {
    expect(rollup('completed', [], [], m(1, 10)).status).toBe('completed');
  });
});
