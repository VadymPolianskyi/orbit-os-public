import { afterEach, describe, expect, it, vi } from 'vitest';
import { formatDate, formatDayLabel, formatMonthLabel, formatShort, toDate, today, weekStart } from './dates';

// Runs with TZ=America/Sao_Paulo (package.json "test" script).
function at(y: number, m: number, d: number, h = 12) {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(y, m - 1, d, h));
}

afterEach(() => {
  vi.useRealTimers();
});

describe('today', () => {
  it('is the local calendar day', () => {
    at(2026, 9, 22);
    expect(today()).toBe('2026-09-22');
  });
  it('late evening stays on the local day (not the UTC one)', () => {
    at(2026, 9, 22, 23);
    expect(today()).toBe('2026-09-22');
  });
});

describe('weekStart (Monday)', () => {
  it('mid-week', () => {
    at(2026, 9, 23); // Wednesday
    expect(weekStart()).toBe('2026-09-21');
  });
  it('Monday is its own week start', () => {
    at(2026, 9, 21);
    expect(weekStart()).toBe('2026-09-21');
  });
  it('Sunday belongs to the week that started the previous Monday', () => {
    at(2026, 9, 27);
    expect(weekStart()).toBe('2026-09-21');
  });
  it('crosses a year boundary', () => {
    at(2027, 1, 1); // Friday
    expect(weekStart()).toBe('2026-12-28');
  });
});

describe('formatting', () => {
  it('parses YYYY-MM-DD as a local date', () => {
    const d = toDate('2026-03-05');
    expect([d.getFullYear(), d.getMonth(), d.getDate(), d.getHours()]).toEqual([2026, 2, 5, 0]);
  });
  it('formatDate / formatShort / formatMonthLabel', () => {
    expect(formatDate('2026-09-01')).toBe('Sep 1, 2026');
    expect(formatShort('2026-09-01')).toBe('Sep 1');
    expect(formatMonthLabel('2026-09-01')).toBe('September 2026');
  });
});

describe('formatDayLabel', () => {
  it('Today / Yesterday / weekday + date', () => {
    at(2026, 9, 22);
    expect(formatDayLabel('2026-09-22')).toBe('Today');
    expect(formatDayLabel('2026-09-21')).toBe('Yesterday');
    expect(formatDayLabel('2026-09-20')).toBe('Sun, Sep 20');
  });
  it('shows the year only when it is not the current one', () => {
    at(2026, 9, 22);
    expect(formatDayLabel('2025-12-01')).toBe('Mon, Dec 1, 2025');
  });
  it('Yesterday across a year boundary', () => {
    at(2026, 1, 1, 8);
    expect(formatDayLabel('2025-12-31')).toBe('Yesterday');
  });
});
