import { describe, expect, it } from 'vitest';
import { DATE_RANGE_LABELS, isWithinRange } from './dateRange';
import { makeEvent } from '../test/fixtures';

// Tuesday 22 Sep 2026, 10:00 local (TZ is pinned to America/Sao_Paulo).
const NOW = new Date(2026, 8, 22, 10, 0);
const at = (d: Date) => makeEvent({ startDate: d.toISOString() });

describe('isWithinRange', () => {
  it('shows undated events only under "all"', () => {
    const undated = makeEvent({ startDate: null });
    expect(isWithinRange(undated, 'all', NOW)).toBe(true);
    for (const r of ['today', 'week', 'month', 'quarter'] as const) expect(isWithinRange(undated, r, NOW)).toBe(false);
  });

  it('never shows events from before today, even under "all"', () => {
    expect(isWithinRange(at(new Date(2026, 8, 21, 23, 59)), 'all', NOW)).toBe(false);
  });

  it('still shows an event from earlier today', () => {
    expect(isWithinRange(at(new Date(2026, 8, 22, 0, 30)), 'today', NOW)).toBe(true);
  });

  it('"today" ends at local midnight', () => {
    expect(isWithinRange(at(new Date(2026, 8, 22, 23, 59)), 'today', NOW)).toBe(true);
    expect(isWithinRange(at(new Date(2026, 8, 23, 0, 0)), 'today', NOW)).toBe(false);
  });

  it('week / month / quarter are 7 / 30 / 90 days from the start of today', () => {
    expect(isWithinRange(at(new Date(2026, 8, 28, 23, 0)), 'week', NOW)).toBe(true);
    expect(isWithinRange(at(new Date(2026, 8, 29, 0, 0)), 'week', NOW)).toBe(false);
    expect(isWithinRange(at(new Date(2026, 9, 21, 23, 0)), 'month', NOW)).toBe(true);
    expect(isWithinRange(at(new Date(2026, 9, 22, 0, 0)), 'month', NOW)).toBe(false);
    expect(isWithinRange(at(new Date(2026, 11, 20, 23, 0)), 'quarter', NOW)).toBe(true);
    expect(isWithinRange(at(new Date(2026, 11, 21, 0, 0)), 'quarter', NOW)).toBe(false);
  });

  it('has a label for every range', () => {
    expect(Object.keys(DATE_RANGE_LABELS).sort()).toEqual(['all', 'month', 'quarter', 'today', 'week']);
  });
});
