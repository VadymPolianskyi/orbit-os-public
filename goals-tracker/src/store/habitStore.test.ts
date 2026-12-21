// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { HABIT_STORE_VERSION, migrateHabitStore, useHabitStore } from './habitStore';
import type { Habit } from '../types';

const habit = (id: string, linkedGoalId?: string): Habit => ({
  id,
  name: id,
  type: 'do',
  emoji: '',
  color: '',
  created: '2026-01-01',
  linkedGoalId,
});

const initial = useHabitStore.getState();

beforeEach(() => {
  localStorage.clear();
  useHabitStore.setState({ ...initial, habits: [habit('a'), habit('b')], logs: {} }, true);
});

describe('setLog', () => {
  const logs = () => useHabitStore.getState().logs;

  it('sets a status outright, whatever it was', () => {
    useHabitStore.getState().setLog('2026-09-22', 'a', 'fail');
    expect(logs()).toEqual({ '2026-09-22': { a: 'fail' } });
    useHabitStore.getState().setLog('2026-09-22', 'a', 'success');
    expect(logs()).toEqual({ '2026-09-22': { a: 'success' } });
  });

  it('choosing the status it already has clears it, pruning an empty day', () => {
    useHabitStore.getState().setLog('2026-09-22', 'a', 'success');
    useHabitStore.getState().setLog('2026-09-22', 'a', 'success');
    expect(logs()).toEqual({});
  });

  it('null clears, and other habits that day are untouched', () => {
    useHabitStore.setState({ logs: { '2026-09-22': { a: 'success', b: 'fail' } } });
    useHabitStore.getState().setLog('2026-09-22', 'a', null);
    expect(logs()).toEqual({ '2026-09-22': { b: 'fail' } });
  });
});

describe('cycleLog', () => {
  it('cycles null -> success -> fail -> null, pruning empty days', () => {
    const cycle = () => useHabitStore.getState().cycleLog('2026-09-22', 'a');
    const logs = () => useHabitStore.getState().logs;
    cycle();
    expect(logs()).toEqual({ '2026-09-22': { a: 'success' } });
    cycle();
    expect(logs()).toEqual({ '2026-09-22': { a: 'fail' } });
    cycle();
    expect(logs()).toEqual({});
  });

  it('leaves other habits on the same day untouched', () => {
    useHabitStore.setState({ logs: { '2026-09-22': { b: 'fail', a: 'fail' } } });
    useHabitStore.getState().cycleLog('2026-09-22', 'a');
    expect(useHabitStore.getState().logs).toEqual({ '2026-09-22': { b: 'fail' } });
  });
});

describe('deleteHabit', () => {
  it('removes the habit and its logs, dropping days that become empty', () => {
    useHabitStore.setState({
      logs: { '2026-09-20': { a: 'success' }, '2026-09-21': { a: 'fail', b: 'success' }, '2026-09-22': { b: 'fail' } },
    });
    useHabitStore.getState().deleteHabit('a');
    const { habits, logs } = useHabitStore.getState();
    expect(habits.map((h) => h.id)).toEqual(['b']);
    expect(logs).toEqual({ '2026-09-21': { b: 'success' }, '2026-09-22': { b: 'fail' } });
  });
});

describe('goal links', () => {
  it('linkHabitToGoal sets/clears, unlinkFromGoal clears only matching habits', () => {
    const s = () => useHabitStore.getState();
    s().linkHabitToGoal('a', 'g1');
    s().linkHabitToGoal('b', 'g2');
    s().unlinkFromGoal('g1');
    expect(s().habits.map((h) => h.linkedGoalId)).toEqual([undefined, 'g2']);
    s().linkHabitToGoal('b', null);
    expect(s().habits[1].linkedGoalId).toBeUndefined();
  });
});

describe('persist migrate', () => {
  it('is wired up and is identity at the current version', () => {
    const opts = useHabitStore.persist.getOptions();
    expect(opts.version).toBe(HABIT_STORE_VERSION);
    const persisted = { habits: [habit('a')], logs: {} };
    expect(opts.migrate!(persisted, 0)).toBe(persisted);
    expect(migrateHabitStore(persisted, 1)).toBe(persisted);
  });
});

describe('relinkGoal', () => {
  it('moves every habit linked to the old goal onto the new one and leaves the rest', () => {
    useHabitStore.setState({ habits: [habit('a', 'g1'), habit('b', 'g2'), habit('c')] });
    useHabitStore.getState().relinkGoal('g1', 'g9');
    const by = (id: string) => useHabitStore.getState().habits.find((h) => h.id === id)!;
    expect(by('a').linkedGoalId).toBe('g9');
    expect(by('b').linkedGoalId).toBe('g2');
    expect(by('c').linkedGoalId).toBeUndefined();
  });
});
