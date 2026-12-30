import { describe, expect, it } from 'vitest';
import { blankHobby } from '../data/hobbyPresets';
import { DEFAULT_WEIGHTS } from '../store/hobbyStore';
import { brokenLimits, healthCoverage, mixOf, plannedPerMonth, practiceOf, rankHobbies, sessionsPerWeek, startCost, weekPlan, weeklyMinutes } from './hobbies';
import type { Hobby, HobbyWeights } from '../types';

const hobby = (id: string, over: Partial<Hobby> = {}): Hobby => ({ ...blankHobby('active'), id, name: id, createdAt: '2026-01-01T00:00:00.000Z', ...over });
const slot = (id: string, day: number, minutes: number, time?: string) => ({ id, day, minutes, time });
const only = (factor: keyof HobbyWeights): HobbyWeights => ({ wish: 0, health: 0, together: 0, ease: 0, cheap: 0, ready: 0, [factor]: 1 });

describe('time', () => {
  it('counts a monthly rhythm as its share of a week', () => {
    const h = hobby('surf', { rhythm: { times: 13, per: 'month', minutes: 60 } });
    expect(sessionsPerWeek(h)).toBeCloseTo(3);
    expect(weeklyMinutes(h)).toBeCloseTo(180);
    expect(plannedPerMonth(h)).toBe(13);
  });

  it('fixed days replace the rhythm', () => {
    const h = hobby('gym', { rhythm: { times: 5, per: 'week', minutes: 60 }, slots: [slot('a', 1, 45), slot('b', 3, 90)] });
    expect(sessionsPerWeek(h)).toBe(2);
    expect(weeklyMinutes(h)).toBe(135);
  });

  it('something rarer than once a month is still planned once', () => {
    expect(plannedPerMonth(hobby('x', { rhythm: { times: 0.2, per: 'month', minutes: 60 } }))).toBe(1);
  });
});

describe('the mix', () => {
  it('adds up energy, time and money', () => {
    const mix = mixOf([
      hobby('a', { energy: 40, monthlyCost: 100, rhythm: { times: 2, per: 'week', minutes: 60 } }),
      hobby('b', { energy: 25, rhythm: { times: 1, per: 'week', minutes: 30 } }),
    ], '2026-03-10');
    expect(mix).toMatchObject({ energy: 65, minutes: 150, monthlyCost: 100 });
  });

  it('health coverage grows with level and frequency, and stops at 100%', () => {
    const twice = { times: 2, per: 'week' as const, minutes: 60 };
    expect(healthCoverage([hobby('a', { health: { strength: 3, mind: 1 }, rhythm: twice })])).toMatchObject({ strength: 1, mind: 2 / 6, cardio: 0 });
    expect(healthCoverage([hobby('a', { health: { cardio: 3 }, rhythm: { ...twice, times: 7 } })]).cardio).toBe(1);
  });

  it('says which limits it breaks; exactly at the limit is fine, and an unset one never breaks', () => {
    const mix = mixOf([hobby('a', { energy: 100, monthlyCost: 200, rhythm: { times: 2, per: 'week', minutes: 60 } })], '2026-03-10');
    expect(brokenLimits(mix, {})).toEqual([]);
    expect(brokenLimits(mix, { weeklyHours: 2, monthlyBudget: 200 })).toEqual([]);
    expect(brokenLimits({ ...mix, energy: 105 }, { weeklyHours: 1.5, monthlyBudget: 199 })).toEqual(['energy', 'time', 'money']);
  });
});

describe('what next', () => {
  it('ranks only what is waiting: not the current ones, not the ones left behind or put off', () => {
    const list = [hobby('now'), hobby('back', { status: 'return' }), hobby('new', { status: 'try' }), hobby('old', { status: 'past' }), hobby('someday', { status: 'try', later: true })];
    expect(rankHobbies(list, DEFAULT_WEIGHTS).map((r) => r.hobby.id).sort()).toEqual(['back', 'new']);
  });

  it('prefers the hobby that covers what the current ones miss', () => {
    const list = [
      hobby('gym', { health: { strength: 3 }, rhythm: { times: 3, per: 'week', minutes: 60 } }),
      hobby('lifting', { status: 'try', health: { strength: 3 } }),
      hobby('yoga', { status: 'try', health: { flexibility: 3 } }),
    ];
    const ranked = rankHobbies(list, only('health'));
    expect(ranked.map((r) => r.hobby.id)).toEqual(['yoga', 'lifting']);
    expect(ranked[0].fills).toEqual(['flexibility']);
    expect(ranked[1]).toMatchObject({ score: 0, fills: [] });
  });

  it.each([
    ['wish', { wish: 5 }, { wish: 2 }],
    ['together', { together: 'yes' }, { together: 'could' }],
    ['ease', { effort: 1 }, { effort: 4 }],
    ['cheap', { cost: 1 }, { cost: 4 }],
    ['ready', { blockers: [{ id: 'b', title: 'done', done: true }] }, { blockers: [{ id: 'b', title: 'open', done: false }] }],
  ] as [keyof HobbyWeights, Partial<Hobby>, Partial<Hobby>][])('weighs %s', (factor, better, worse) => {
    const list = [hobby('a-worse', { status: 'try', ...worse }), hobby('z-better', { status: 'try', ...better })];
    expect(rankHobbies(list, only(factor))[0].hobby.id).toBe('z-better');
  });

  it('still gives a score from 0 to 100 when every weight is 0', () => {
    const none: HobbyWeights = { ...only('wish'), wish: 0 };
    const best = hobby('best', { status: 'try', wish: 5, effort: 1, cost: 1, together: 'yes', health: { strength: 3, cardio: 3, flexibility: 3, coordination: 3, mind: 3 } });
    expect(rankHobbies([best], none)[0].score).toBe(100);
  });
});

it('the cost to start counts only what is still in the way', () => {
  const blockers = [
    { id: '1', title: 'bikes', done: false, cost: 500 },
    { id: '2', title: 'helmet', done: true, cost: 100 },
    { id: '3', title: 'find a route', done: false },
  ];
  expect(startCost(hobby('cycling', { blockers }))).toBe(500);
});

it('practice counts this month apart from the total, for that hobby only', () => {
  const s = (id: string, hobbyId: string, date: string) => ({ id, hobbyId, date });
  const sessions = [s('1', 'a', '2026-02-28'), s('2', 'a', '2026-03-01'), s('3', 'b', '2026-03-02'), s('4', 'a', '2025-03-05')];
  expect(practiceOf('a', sessions, '2026-03-10')).toEqual({ thisMonth: 1, total: 3, last: '2026-03-01' });
  expect(practiceOf('c', sessions, '2026-03-10')).toEqual({ thisMonth: 0, total: 0, last: null });
});

it('the week starts on Monday and lists each day by time, untimed last', () => {
  const week = weekPlan([hobby('gym', { slots: [slot('1', 1, 60), slot('2', 0, 30)] }), hobby('run', { slots: [slot('3', 1, 40, '07:00')] })]);
  expect(week.map((d) => d.day)).toEqual([1, 2, 3, 4, 5, 6, 0]);
  expect(week[0].items.map((i) => i.hobby.id)).toEqual(['run', 'gym']);
  expect(week[0].minutes).toBe(100);
  expect(week[6].minutes).toBe(30);
});
