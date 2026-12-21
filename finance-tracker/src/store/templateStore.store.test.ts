// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { useTemplateStore } from './templateStore';
import type { SpendingTemplate } from '../types';

const base: SpendingTemplate = {
  id: 't1', categoryId: 'c1', name: 'Internet', plannedAmount: 100,
  isRecurring: true, recurringMonths: [], recurringYears: [],
};

beforeEach(() => {
  localStorage.clear();
  useTemplateStore.setState(useTemplateStore.getInitialState(), true);
});
afterEach(() => vi.useRealTimers());

describe('persist migrate', () => {
  const migrate = (state: unknown, version: number) =>
    useTemplateStore.persist.getOptions().migrate!(state, version) as { templates: SpendingTemplate[] };

  it('v0 flat monthlyAmounts are scoped to the current year only, and recurringYears is backfilled', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 8, 1));
    const legacy = { ...base, monthlyAmounts: { 3: 150, 4: 160 }, recurringYears: undefined };
    const { templates } = migrate({ templates: [legacy] }, 0);
    expect(templates[0].monthlyAmounts).toEqual({ 2026: { 3: 150, 4: 160 } });
    expect(templates[0].recurringYears).toEqual([]);
  });

  it('already-nested monthlyAmounts and existing recurringYears are left alone', () => {
    const t = { ...base, monthlyAmounts: { 2025: { 1: 1 } }, recurringYears: [2025] };
    expect(migrate({ templates: [t] }, 1).templates[0]).toEqual(t);
  });

  it('tolerates a persisted state without templates', () => {
    expect(migrate({}, 0).templates).toEqual([]);
  });
});

describe('getTemplatesForMonth', () => {
  const names = (y: number, m: number) => useTemplateStore.getState().getTemplatesForMonth(y, m).map((t) => t.id);

  it('filters by isRecurring, months, per-year month overrides, years and skipped months', () => {
    useTemplateStore.setState({
      templates: [
        { ...base, id: 'every' },
        { ...base, id: 'off', isRecurring: false },
        { ...base, id: 'q1', recurringMonths: [1, 2, 3] },
        { ...base, id: 'byYear', recurringMonths: [1], recurringMonthsByYear: { 2027: [6] } },
        { ...base, id: 'only2027', recurringYears: [2027] },
        { ...base, id: 'skipped', skippedMonths: { 2026: [1] } },
      ],
    });
    expect(names(2026, 1)).toEqual(['every', 'q1', 'byYear']);
    expect(names(2026, 6)).toEqual(['every', 'skipped']);
    expect(names(2027, 1)).toEqual(['every', 'q1', 'only2027', 'skipped']);
    expect(names(2027, 6)).toEqual(['every', 'byYear', 'only2027', 'skipped']);
  });

  it('addSkippedMonth / removeSkippedMonth keep the year list sorted and prune empty years', () => {
    useTemplateStore.setState({ templates: [base] });
    const { addSkippedMonth, removeSkippedMonth } = useTemplateStore.getState();
    addSkippedMonth('t1', 2026, 5);
    addSkippedMonth('t1', 2026, 2);
    addSkippedMonth('t1', 2026, 2);
    expect(useTemplateStore.getState().templates[0].skippedMonths).toEqual({ 2026: [2, 5] });
    removeSkippedMonth('t1', 2026, 2);
    removeSkippedMonth('t1', 2026, 5);
    expect(useTemplateStore.getState().templates[0].skippedMonths).toEqual({});
  });
});
