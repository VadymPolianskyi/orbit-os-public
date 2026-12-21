import { describe, expect, it } from 'vitest';
import { lessonMonth, lessonRate, weekdayCounts, withAdjustment, withoutAdjustments } from './lessonSelectors';
import { isOneTimeTemplate, templateMonthAmount } from './recurringDebtSelectors';
import { PERSONAL_SCHEDULE } from '../store/lessonTemplates';
import type { SpendingTemplate } from '../types';

describe('lessons', () => {
  it('counts weekdays in a month', () => {
    // Jan 2027 starts on a Friday: 5 Fridays, Saturdays and Sundays, 4 of the rest.
    expect(weekdayCounts(2027, 1)).toEqual([5, 4, 4, 4, 4, 5, 5]);
  });

  it('picks the rate in force that month', () => {
    expect(lessonRate(PERSONAL_SCHEDULE, 2026, 12)).toBe(10000);
    expect(lessonRate(PERSONAL_SCHEDULE, 2027, 1)).toBe(11000);
  });

  it('counts both people from their weekdays (Dec 2026 at R$100, Jan 2027 at R$110)', () => {
    // Dec 2026 starts on a Tuesday: Mon 4, Tue 5, Wed 5, Thu 5, Fri 4 → Vadym 4+5+5 = 14, Joyce 5+5+4 = 14.
    const dec = lessonMonth(PERSONAL_SCHEDULE, 2026, 12);
    expect(dec.people.map((p) => p.lessons)).toEqual([14, 14]);
    expect(dec.total).toBe(280000);
    // Jan 2027: Mon–Thu 4 each, Fri 5 → Vadym 12, Joyce 13 → 25 × 110.
    expect(lessonMonth(PERSONAL_SCHEDULE, 2027, 1).total).toBe(25 * 11000);
  });

  it('takes a skipped lesson off that month only, and undoes it', () => {
    const s = withAdjustment(PERSONAL_SCHEDULE, 2026, 12, 'vadym', -1, 'gripe');
    const dec = lessonMonth(s, 2026, 12);
    expect(dec.people[0]).toMatchObject({ lessons: 13, delta: -1, notes: ['gripe'] });
    expect(dec.total).toBe(270000);
    expect(lessonMonth(s, 2026, 11).total).toBe(lessonMonth(PERSONAL_SCHEDULE, 2026, 11).total);
    expect(withAdjustment(s, 2026, 12, 'vadym', 1).adjustments).toBeUndefined();
    expect(withoutAdjustments(s, 2026, 12).adjustments).toBeUndefined();
  });

  it('drives the template amount', () => {
    const tpl = { plannedAmount: 240000, monthlyAmounts: { 2026: { 12: 1 } }, lessons: PERSONAL_SCHEDULE } as Pick<SpendingTemplate, 'plannedAmount' | 'monthlyAmounts' | 'lessons'>;
    expect(templateMonthAmount(tpl, 2026, 12)).toBe(280000);
  });
});

describe('isOneTimeTemplate', () => {
  const base = { recurringMonths: [] as number[], recurringYears: [] as number[] };
  it('IPVA cotas in a given year are one-time, rent and a six-month subscription are not', () => {
    expect(isOneTimeTemplate({ ...base, recurringYears: [2026], recurringMonths: [9, 10, 11] })).toBe(true);
    expect(isOneTimeTemplate(base)).toBe(false);
    expect(isOneTimeTemplate({ ...base, recurringYears: [2026], recurringMonths: [1, 2, 3, 4, 5, 6] })).toBe(false);
  });
  it('the template’s own choice wins', () => {
    expect(isOneTimeTemplate({ ...base, oneTime: true })).toBe(true);
    expect(isOneTimeTemplate({ ...base, recurringYears: [2026], recurringMonths: [9], oneTime: false })).toBe(false);
  });
});
