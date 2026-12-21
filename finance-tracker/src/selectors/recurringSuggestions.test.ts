import { describe, it, expect } from 'vitest';
import { detectRecurringSuggestions } from './recurringSuggestions';
import type { MonthlyEntry, SpendingTemplate } from '../types';

let seq = 0;
const quick = (month: number, over: Partial<MonthlyEntry> = {}): MonthlyEntry => ({
  id: `q${seq++}`, year: 2026, month, categoryId: 'c1', name: 'Academia', plannedAmount: 10000,
  actualAmount: 10000, isPaid: true, isQuickExpense: true, dueDayOfMonth: 5, ...over,
});

describe('detectRecurringSuggestions', () => {
  it('suggests a quick expense seen in 3+ distinct months around the same day', () => {
    const entries = [quick(1, { dueDayOfMonth: 3 }), quick(2, { dueDayOfMonth: 7, actualAmount: 12000 }), quick(3, { dueDayOfMonth: 5, name: ' academia ' })];
    const [s] = detectRecurringSuggestions(entries, [], []);
    expect(s).toMatchObject({ signature: 'academia::c1', occurrences: 3, distinctMonths: 3, averageAmount: 10667, averageDayOfMonth: 5 });
    expect(s.entryIds).toHaveLength(3);
  });

  it('needs 3 DISTINCT months, not 3 occurrences', () => {
    expect(detectRecurringSuggestions([quick(1), quick(1), quick(2)], [], [])).toEqual([]);
  });

  it('a year edge still counts as distinct months', () => {
    const entries = [quick(11, { year: 2025 }), quick(12, { year: 2025 }), quick(1)];
    expect(detectRecurringSuggestions(entries, [], [])).toHaveLength(1);
  });

  it('skips irregular days, dismissed signatures, already-templated names and non-quick entries', () => {
    const regular = [quick(1), quick(2), quick(3)];
    expect(detectRecurringSuggestions([quick(1, { dueDayOfMonth: 1 }), quick(2, { dueDayOfMonth: 25 }), quick(3)], [], [])).toEqual([]);
    expect(detectRecurringSuggestions(regular, [], ['academia::c1'])).toEqual([]);
    const tpl = { id: 't', name: 'ACADEMIA', categoryId: 'c1' } as SpendingTemplate;
    expect(detectRecurringSuggestions(regular, [tpl], [])).toEqual([]);
    expect(detectRecurringSuggestions(regular.map((e) => ({ ...e, isQuickExpense: false })), [], [])).toEqual([]);
  });

  it('sorts by distinct months, most first', () => {
    const entries = [quick(1), quick(2), quick(3), ...[1, 2, 3, 4].map((m) => quick(m, { name: 'Mercado' }))];
    expect(detectRecurringSuggestions(entries, [], []).map((s) => s.name)).toEqual(['Mercado', 'Academia']);
  });
});
