import { describe, it, expect, afterEach, vi } from 'vitest';
import { getTodayISO, toLocalISODate, daysRemainingInMonth, getCurrentYearMonth, formatDayHeader } from './dateUtils';
import { setLang } from '../i18n/lang';

// Runs under TZ=America/Sao_Paulo (UTC-3, see the test script).
describe('getTodayISO — local date, not UTC', () => {
  afterEach(() => vi.useRealTimers());

  it('is still "today" at 22:30 in Brazil, when UTC has already rolled over', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 8, 30, 22, 30)); // 30 Sep 22:30 local = 1 Oct 01:30 UTC
    expect(getTodayISO()).toBe('2026-09-30');
  });

  it('handles the year edge at 23:59 on 31 Dec', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 31, 23, 59));
    expect(getTodayISO()).toBe('2026-12-31');
    expect(getCurrentYearMonth()).toEqual({ year: 2026, month: 12 });
  });

  it('toLocalISODate zero-pads month and day', () => {
    expect(toLocalISODate(new Date(2026, 0, 5, 23))).toBe('2026-01-05');
  });

  it('daysRemainingInMonth counts today', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 1, 28, 10)); // last day of Feb 2026
    expect(daysRemainingInMonth(2026, 2)).toBe(1);
  });
});

describe('formatDayHeader follows the language', () => {
  afterEach(() => vi.useRealTimers());

  it('writes today, yesterday and older days in English and Portuguese', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 7, 10, 12));
    setLang('en');
    expect(formatDayHeader('2026-08-10')).toBe('Today');
    expect(formatDayHeader('2026-08-09')).toBe('Yesterday');
    expect(formatDayHeader('2026-08-04')).toBe('Tuesday, August 4');
    setLang('pt');
    expect(formatDayHeader('2026-08-10')).toBe('Hoje');
    expect(formatDayHeader('2026-08-04')).toBe('Terça-feira, 4 de agosto');
    expect(formatDayHeader('2025-08-04')).toBe('Segunda-feira, 4 de agosto de 2025');
  });
});
