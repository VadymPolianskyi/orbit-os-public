import { describe, expect, it } from 'vitest';
import { buildRoadmap } from './roadmapTree';
import { buildSearchIndex, scoreMatch, searchEntries } from './search';
import type { Goal, Habit, SubGoal, Task } from '../types';

const T = '2026-01-01T00:00:00.000Z';
const goal = (id: string, title: string): Goal => ({ id, title, createdAt: T });
const sub = (id: string, goalId: string, title: string, parentId?: string): SubGoal => ({ id, goalId, parentId, title, order: 0, createdAt: T });
const task = (id: string, subGoalId: string, title: string): Task => ({ id, subGoalId, title, status: 'not-started', createdAt: T });
const habit: Habit = { id: 'h', name: 'Read daily', type: 'do', emoji: '📖', color: '#000', created: '2026-01-01' };

const roadmap = buildRoadmap(
  [goal('g', 'Learn Spanish'), goal('h2', 'Run a marathon')],
  [sub('s', 'g', 'Vocabulary'), sub('s2', 'g', 'Verbs', 's')],
  [task('t', 's', 'Memorize 50 words'), task('t2', 's2', 'Conjugate ser')],
  []
);
const index = buildSearchIndex(roadmap, [habit]);

describe('buildSearchIndex', () => {
  it('lists goals, sub-goals at any depth, tasks and habits with where they live', () => {
    const by = (key: string) => index.find((e) => e.key === key)!;
    expect(index).toHaveLength(7);
    expect(by('g:g')).toMatchObject({ kind: 'goal', context: '', icon: '🎯' });
    expect(by('s:s')).toMatchObject({ kind: 'subgoal', context: 'Learn Spanish', goalId: 'g', focusId: 's' });
    expect(by('s:s2')).toMatchObject({ context: 'Learn Spanish › Vocabulary', focusId: 's2' });
    expect(by('t:t2')).toMatchObject({ kind: 'task', context: 'Learn Spanish › Vocabulary › Verbs', focusId: 's2', goalId: 'g' });
    expect(by('h:h')).toMatchObject({ kind: 'habit', title: 'Read daily', icon: '📖' });
  });
});

describe('scoreMatch', () => {
  it('ranks exact > prefix > word start > contains > in-order letters > none', () => {
    const s = (t: string) => scoreMatch('run', t);
    expect(s('run')).toBeGreaterThan(s('Running club'));
    expect(s('Running club')).toBeGreaterThan(s('Fun run'));
    expect(s('Fun run')).toBeGreaterThan(s('Prune'));
    expect(s('Prune')).toBeGreaterThan(s('r u n'.replace(/ /g, '-')));
    expect(scoreMatch('run', 'swim')).toBe(0);
  });
  it('is case-insensitive and treats a blank query as matching', () => {
    expect(scoreMatch('SPA', 'learn spanish')).toBeGreaterThan(0);
    expect(scoreMatch('', 'anything')).toBeGreaterThan(0);
  });
});

describe('searchEntries', () => {
  it('finds across kinds and orders by relevance', () => {
    expect(searchEntries(index, 'verb').map((e) => e.key)).toEqual(['s:s2', 't:t2']); // the sub-goal itself first, then the task under it
    expect(searchEntries(index, 'span').map((e) => e.key)[0]).toBe('g:g');
  });
  it('matches on context too, so a goal’s steps show up when you type the goal', () => {
    const keys = searchEntries(index, 'spanish').map((e) => e.key);
    expect(keys[0]).toBe('g:g');
    expect(keys).toEqual(expect.arrayContaining(['s:s', 's:s2', 't:t', 't:t2']));
  });
  it('shows the goals when nothing is typed, and respects the limit', () => {
    expect(searchEntries(index, '').map((e) => e.key)).toEqual(['g:g', 'g:h2']);
    expect(searchEntries(index, 'a', 2)).toHaveLength(2);
  });
  it('returns nothing for a miss', () => {
    expect(searchEntries(index, 'zzz')).toEqual([]);
  });
});
