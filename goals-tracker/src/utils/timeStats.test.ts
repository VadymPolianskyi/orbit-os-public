import { describe, expect, it } from 'vitest';
import { dailyTotals, formatMinutes, newestFirst, parseDuration } from './timeStats';
import type { TimeEntry } from '../types';

const e = (id: string, date: string, minutes: number, createdAt = '2026-01-01T00:00:00Z'): TimeEntry => ({
  id,
  kind: 'task',
  targetId: 't',
  date,
  minutes,
  createdAt,
});

describe('formatMinutes', () => {
  it('formats minutes, whole hours and mixed', () => {
    expect(formatMinutes(0)).toBe('0m');
    expect(formatMinutes(45)).toBe('45m');
    expect(formatMinutes(60)).toBe('1h');
    expect(formatMinutes(150)).toBe('2h 30m');
    expect(formatMinutes(1510)).toBe('25h 10m');
  });
  it('rounds and never goes negative', () => {
    expect(formatMinutes(59.6)).toBe('1h');
    expect(formatMinutes(-5)).toBe('0m');
  });
});

describe('parseDuration', () => {
  it('combines hours and minutes, allowing decimals and blanks', () => {
    expect(parseDuration('1', '30')).toBe(90);
    expect(parseDuration('', '45')).toBe(45);
    expect(parseDuration('2', '')).toBe(120);
    expect(parseDuration('1.5', '')).toBe(90);
    expect(parseDuration('0', '90')).toBe(90);
  });
  it('rejects empty, zero, negative and non-numeric input', () => {
    expect(parseDuration('', '')).toBeNull();
    expect(parseDuration('0', '0')).toBeNull();
    expect(parseDuration('-1', '30')).toBeNull();
    expect(parseDuration('abc', '')).toBeNull();
    expect(parseDuration('1', 'x')).toBeNull();
  });
});

describe('dailyTotals', () => {
  it('sums per day over a window ending today, oldest first, zero-filled', () => {
    const out = dailyTotals([e('a', '2026-10-13', 30), e('b', '2026-10-13', 45), e('c', '2026-10-11', 60), e('old', '2026-09-01', 999)], 4, '2026-10-13');
    expect(out).toEqual([
      { date: '2026-10-10', minutes: 0 },
      { date: '2026-10-11', minutes: 60 },
      { date: '2026-10-12', minutes: 0 },
      { date: '2026-10-13', minutes: 75 },
    ]);
  });
  it('crosses month and year boundaries', () => {
    expect(dailyTotals([], 3, '2027-01-01').map((d) => d.date)).toEqual(['2026-12-30', '2026-12-31', '2027-01-01']);
  });
});

describe('newestFirst', () => {
  it('orders by day, then by when it was logged', () => {
    const out = newestFirst([e('a', '2026-10-01', 1), e('b', '2026-10-03', 1, '2026-10-03T08:00:00Z'), e('c', '2026-10-03', 1, '2026-10-03T09:00:00Z')]);
    expect(out.map((x) => x.id)).toEqual(['c', 'b', 'a']);
  });
});
