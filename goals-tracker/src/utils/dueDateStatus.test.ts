import { describe, expect, it } from 'vitest';
import { daysUntilDue, dueDateLabel, dueDateUrgency } from './dueDateStatus';

const today = new Date(2026, 8, 22, 23, 30); // Sep 22, late evening local

describe('daysUntilDue', () => {
  it('returns signed calendar days, null for missing/invalid dates', () => {
    expect(daysUntilDue('2026-09-22', today)).toBe(0);
    expect(daysUntilDue('2026-09-23', today)).toBe(1);
    expect(daysUntilDue('2026-09-20', today)).toBe(-2);
    expect(daysUntilDue('2027-01-01', today)).toBe(101);
    expect(daysUntilDue(undefined, today)).toBeNull();
    expect(daysUntilDue('', today)).toBeNull();
    expect(daysUntilDue('not-a-date', today)).toBeNull();
  });
});

describe('dueDateUrgency', () => {
  it('classifies overdue / due-soon (0..7 days) / on-track / none', () => {
    expect(dueDateUrgency('2026-09-21', today)).toBe('overdue');
    expect(dueDateUrgency('2026-09-22', today)).toBe('due-soon');
    expect(dueDateUrgency('2026-09-29', today)).toBe('due-soon');
    expect(dueDateUrgency('2026-09-30', today)).toBe('on-track');
    expect(dueDateUrgency(undefined, today)).toBe('none');
    expect(dueDateUrgency('garbage', today)).toBe('none');
  });
});

describe('dueDateLabel', () => {
  it('formats today, overdue and upcoming', () => {
    expect(dueDateLabel('2026-09-22', today)).toBe('Due today');
    expect(dueDateLabel('2026-09-19', today)).toBe('3d overdue');
    expect(dueDateLabel('2026-09-25', today)).toBe('Due in 3d');
  });
});
