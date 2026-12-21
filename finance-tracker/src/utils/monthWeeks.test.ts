import { describe, it, expect } from 'vitest';
import { monthWeeks } from './monthWeeks';

describe('monthWeeks', () => {
  it('splits Nov 2026 (starts on a Sunday) into Monday-start weeks with whole weekends', () => {
    const weeks = monthWeeks(2026, 11);
    expect(weeks.map((w) => [w.from, w.to])).toEqual([[1, 1], [2, 8], [9, 15], [16, 22], [23, 29], [30, 30]]);
    // Day 1 is a lone Sunday; the last week (Mon 30) has no weekend.
    expect(weeks[0].weekend).toEqual({ from: 1, to: 1 });
    expect(weeks[1].weekend).toEqual({ from: 7, to: 8 });
    expect(weeks[5].weekend).toBeNull();
  });

  it('handles a February that is exactly four weeks (Feb 2027 starts on a Monday)', () => {
    const weeks = monthWeeks(2027, 2);
    expect(weeks).toHaveLength(4);
    expect(weeks.every((w) => w.weekend && w.weekend.to - w.weekend.from === 1)).toBe(true);
  });
});
