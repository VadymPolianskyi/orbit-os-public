import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { bestStreak, currentStreak, daysIn, getLog, monthPct, todayKey } from './habitStats';
import type { HabitLogs, LogStatus } from '../types';

// Ported legacy algorithms — these tests pin the CURRENT behavior (including
// the fail-today quirk, deferred as G3), they don't define new behavior.

const H = 'h';
const logsOf = (entries: Record<string, LogStatus>, habitId = H): HabitLogs =>
  Object.fromEntries(Object.entries(entries).map(([d, s]) => [d, { [habitId]: s }]));

const at = (iso: string) => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(iso));
};

afterEach(() => {
  vi.useRealTimers();
});

describe('todayKey / getLog', () => {
  it('uses the local calendar date, not UTC', () => {
    at('2026-03-01T01:30:00Z'); // 22:30 on Feb 28 in São Paulo (UTC-3)
    expect(todayKey()).toBe('2026-02-28');
  });

  it('returns null for untracked days/habits', () => {
    const logs = logsOf({ '2026-01-01': 'fail' });
    expect(getLog(logs, '2026-01-01', H)).toBe('fail');
    expect(getLog(logs, '2026-01-01', 'other')).toBeNull();
    expect(getLog(logs, '2026-01-02', H)).toBeNull();
  });
});

describe('currentStreak', () => {
  beforeEach(() => at('2026-03-02T12:00:00-03:00'));

  it('counts consecutive successes ending today', () => {
    expect(currentStreak(logsOf({ '2026-03-02': 'success', '2026-03-01': 'success', '2026-02-28': 'success' }), H)).toBe(3);
  });

  it('crosses a month edge (Feb 28 -> Mar 1 in a non-leap year)', () => {
    expect(
      currentStreak(logsOf({ '2026-03-02': 'success', '2026-03-01': 'success', '2026-02-28': 'success', '2026-02-27': 'success' }), H)
    ).toBe(4);
  });

  it('starts from yesterday when today is unmarked', () => {
    expect(currentStreak(logsOf({ '2026-03-01': 'success', '2026-02-28': 'success' }), H)).toBe(2);
  });

  it('skips a day marked fail today and keeps counting from yesterday (current behavior, G3)', () => {
    expect(currentStreak(logsOf({ '2026-03-02': 'fail', '2026-03-01': 'success', '2026-02-28': 'success' }), H)).toBe(2);
  });

  it('stops at a gap or a fail', () => {
    expect(currentStreak(logsOf({ '2026-03-02': 'success', '2026-02-28': 'success' }), H)).toBe(1);
    expect(currentStreak(logsOf({ '2026-03-02': 'success', '2026-03-01': 'fail', '2026-02-28': 'success' }), H)).toBe(1);
    expect(currentStreak({}, H)).toBe(0);
  });

  it('crosses a year edge', () => {
    at('2026-01-01T09:00:00-03:00');
    expect(currentStreak(logsOf({ '2026-01-01': 'success', '2025-12-31': 'success', '2025-12-30': 'success' }), H)).toBe(3);
  });

  it('ignores other habits on the same days', () => {
    const logs: HabitLogs = { '2026-03-02': { other: 'success' }, '2026-03-01': { other: 'success', [H]: 'success' } };
    expect(currentStreak(logs, H)).toBe(1);
    expect(currentStreak(logs, 'other')).toBe(2);
  });
});

describe('bestStreak', () => {
  it('is 0 with no successes and 1 for a single success', () => {
    expect(bestStreak({}, H)).toBe(0);
    expect(bestStreak(logsOf({ '2026-01-01': 'fail' }), H)).toBe(0);
    expect(bestStreak(logsOf({ '2026-01-01': 'success' }), H)).toBe(1);
  });

  it('finds the longest run across gaps and fails', () => {
    const logs = logsOf({
      '2026-01-01': 'success',
      '2026-01-02': 'success',
      '2026-01-03': 'fail',
      '2026-01-04': 'success',
      '2026-01-05': 'success',
      '2026-01-06': 'success',
      '2026-01-08': 'success',
    });
    expect(bestStreak(logs, H)).toBe(3);
  });

  it('crosses month edges, including leap-year Feb 29', () => {
    expect(bestStreak(logsOf({ '2028-02-28': 'success', '2028-02-29': 'success', '2028-03-01': 'success' }), H)).toBe(3);
    // non-leap: Feb 28 -> Mar 1 is consecutive
    expect(bestStreak(logsOf({ '2026-02-27': 'success', '2026-02-28': 'success', '2026-03-01': 'success' }), H)).toBe(3);
    // 30-day month: Apr 30 -> May 1
    expect(bestStreak(logsOf({ '2026-04-30': 'success', '2026-05-01': 'success' }), H)).toBe(2);
  });

  it('crosses a year edge', () => {
    expect(bestStreak(logsOf({ '2025-12-30': 'success', '2025-12-31': 'success', '2026-01-01': 'success' }), H)).toBe(3);
  });

  it('does not depend on insertion order of the logs object', () => {
    const logs = logsOf({ '2026-01-03': 'success', '2026-01-01': 'success', '2026-01-02': 'success' });
    expect(bestStreak(logs, H)).toBe(3);
  });
});

describe('monthPct', () => {
  it('counts tracked days only, up to today', () => {
    at('2026-09-10T12:00:00-03:00');
    const logs = logsOf({
      '2026-09-01': 'success',
      '2026-09-02': 'fail',
      '2026-09-03': 'success',
      '2026-09-10': 'success',
      '2026-09-11': 'fail', // future — ignored
    });
    expect(monthPct(logs, H, 2026, 8)).toBe(75);
  });

  it('is 0 with no tracked days', () => {
    at('2026-09-10T12:00:00-03:00');
    expect(monthPct({}, H, 2026, 8)).toBe(0);
    expect(monthPct(logsOf({ '2026-10-01': 'success' }), H, 2026, 9)).toBe(0); // entire month in the future
  });

  it('covers a full past month', () => {
    at('2026-09-10T12:00:00-03:00');
    expect(monthPct(logsOf({ '2026-02-01': 'success', '2026-02-28': 'fail', '2026-02-15': 'fail' }), H, 2026, 1)).toBe(33);
  });
});

describe('daysIn', () => {
  it('returns month lengths (0-based month), including leap years', () => {
    expect(daysIn(2026, 0)).toBe(31);
    expect(daysIn(2026, 1)).toBe(28);
    expect(daysIn(2028, 1)).toBe(29);
    expect(daysIn(2100, 1)).toBe(28);
    expect(daysIn(2000, 1)).toBe(29);
    expect(daysIn(2026, 3)).toBe(30);
    expect(daysIn(2026, 11)).toBe(31);
  });
});
