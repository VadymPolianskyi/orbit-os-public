// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { QUICK_ACTIONS, rankQuickActions, recordUse, loadUsage, saveUsage } from './quickActions';

const NOW = new Date('2026-12-16T12:00:00-03:00').getTime();
const DAY = 86_400_000;
const ids = (u: Parameters<typeof rankQuickActions>[0], now = NOW) => rankQuickActions(u, now).map((a) => a.id);

describe('quick actions ranking', () => {
  beforeEach(() => localStorage.clear());

  it('with no history keeps the default order (how often each is done in the data)', () => {
    expect(ids({})).toEqual(QUICK_ACTIONS.map((a) => a.id));
    expect(ids({})[0]).toBe('spending');
  });

  it('the most used action moves first; unused ones keep their default order after it', () => {
    let u = {};
    for (let i = 0; i < 3; i++) u = recordUse(u, 'weight', NOW);
    expect(ids(u).slice(0, 3)).toEqual(['weight', 'spending', 'food']);
  });

  it('recent use beats old use: a score halves every 30 days', () => {
    let u = {};
    u = recordUse(recordUse(u, 'medicine', NOW - 90 * DAY), 'medicine', NOW - 90 * DAY); // 2 uses, 3 half-lives ago → 0.25
    u = recordUse(u, 'events', NOW); // 1 use today
    expect(ids(u).indexOf('events')).toBeLessThan(ids(u).indexOf('medicine'));
  });

  it('recording decays the old score before adding', () => {
    const u = recordUse({ food: { score: 4, at: NOW - 30 * DAY } }, 'food', NOW);
    expect(u.food!.score).toBeCloseTo(3);
    expect(u.food!.at).toBe(NOW);
  });

  it('usage is stored per person and survives junk in storage', () => {
    saveUsage('vadym', recordUse({}, 'food', NOW));
    expect(loadUsage('vadym').food?.score).toBe(1);
    expect(loadUsage('joyce')).toEqual({});
    localStorage.setItem('orbit:quick-usage:anon', '{not json');
    expect(loadUsage(null)).toEqual({});
    localStorage.setItem('orbit:quick-usage:anon', '[1]');
    expect(loadUsage(null)).toEqual({});
    expect(ids({ food: { score: NaN, at: NOW } })).toEqual(QUICK_ACTIONS.map((a) => a.id));
  });
});
