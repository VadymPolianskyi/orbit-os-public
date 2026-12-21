import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { dayOfWeekData, sortedHabits, weeklyCompletionData } from './habitCharts';
import type { Habit } from '../types';

// Rows are typed by their label key only; per-habit columns are dynamic.
const val = (row: object, key = 'h') => (row as Record<string, unknown>)[key];

const habit = (id: string, type: Habit['type']): Habit => ({ id, name: id, type, emoji: '', color: '', created: '' });

describe('sortedHabits', () => {
  it('puts avoid habits first, preserving order within each group, without mutating', () => {
    const input = [habit('d1', 'do'), habit('a1', 'avoid'), habit('d2', 'do'), habit('a2', 'avoid')];
    expect(sortedHabits(input).map((h) => h.id)).toEqual(['a1', 'a2', 'd1', 'd2']);
    expect(input.map((h) => h.id)).toEqual(['d1', 'a1', 'd2', 'a2']);
  });
});

describe('weeklyCompletionData', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-09-23T12:00:00-03:00')); // Wednesday
  });
  afterEach(() => vi.useRealTimers());

  it('returns 8 Sunday-aligned weeks, oldest first', () => {
    const rows = weeklyCompletionData([], {});
    expect(rows.map((r) => r.week)).toEqual(['8/2', '8/9', '8/16', '8/23', '8/30', '9/6', '9/13', '9/20']);
  });

  it('computes % success among tracked days per week, null when untracked, skipping future days', () => {
    const h = habit('h', 'do');
    const logs = {
      '2026-09-20': { h: 'success' as const },
      '2026-09-21': { h: 'fail' as const },
      '2026-09-23': { h: 'success' as const },
      '2026-09-24': { h: 'fail' as const }, // future — skipped
      '2026-09-13': { h: 'success' as const }, // previous week (Sunday)
    };
    const rows = weeklyCompletionData([h], logs);
    expect(val(rows[7])).toBe(67);
    expect(val(rows[6])).toBe(100);
    expect(val(rows[5])).toBeNull();
  });
});

describe('dayOfWeekData', () => {
  it('buckets Mon..Sun across all history', () => {
    const h = habit('h', 'do');
    const logs = {
      '2026-09-21': { h: 'success' as const }, // Mon
      '2026-09-14': { h: 'fail' as const }, // Mon
      '2026-09-20': { h: 'success' as const }, // Sun
      '2026-09-22': { other: 'success' as const }, // Tue, other habit only
    };
    const rows = dayOfWeekData([h], logs);
    expect(rows.map((r) => r.day)).toEqual(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']);
    expect(val(rows[0])).toBe(50);
    expect(val(rows[1])).toBeNull();
    expect(val(rows[6])).toBe(100);
  });
});
