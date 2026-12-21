import { describe, expect, it } from 'vitest';
import { buildForYouSections, endOfWeekend } from './forYou';
import { makeEvent } from '../test/fixtures';

// Tuesday 22 Sep 2026, noon in São Paulo (tests run with TZ=America/Sao_Paulo).
const NOW = new Date('2026-09-22T12:00:00-03:00');
const at = (day: number) => new Date(`2026-09-${String(day).padStart(2, '0')}T20:00:00-03:00`).toISOString();

describe('endOfWeekend', () => {
  it('is the end of the coming Sunday — or of today on a Sunday', () => {
    expect(endOfWeekend(NOW).toISOString()).toBe(new Date('2026-09-27T23:59:59.999-03:00').toISOString());
    const sunday = new Date('2026-09-27T10:00:00-03:00');
    expect(endOfWeekend(sunday).toISOString()).toBe(new Date('2026-09-27T23:59:59.999-03:00').toISOString());
  });
});

describe('buildForYouSections', () => {
  it('splits picks into until-Sunday, next weeks and worth-the-trip, best score first', () => {
    const sections = buildForYouSections([
      makeEvent({ id: 'sat', startDate: at(26), score: 70 }),
      makeEvent({ id: 'fri', startDate: at(25), score: 88 }),
      makeEvent({ id: 'next', startDate: at(30), score: 75 }),
      makeEvent({ id: 'undated', startDate: null, score: 60 }),
      makeEvent({ id: 'garopaba', startDate: at(26), score: 80, distanceKm: 72 }),
      makeEvent({ id: 'regional', startDate: at(29), score: 66, facet: 'regional' }),
      makeEvent({ id: 'meh', startDate: at(24), score: 30 }),
      makeEvent({ id: 'past', startDate: '2026-09-20T20:00:00-03:00', score: 99 }),
      makeEvent({ id: 'far-future', startDate: '2026-12-30T20:00:00-03:00', score: 99 }),
    ], NOW);
    expect(sections.map((s) => [s.id, s.events.map((e) => e.id)])).toEqual([
      ['soon', ['fri', 'sat']],
      ['upcoming', ['next', 'undated']],
      ['trip', ['garopaba', 'regional']],
    ]);
  });

  it('keeps unscored (older) events visible and drops empty sections', () => {
    const sections = buildForYouSections([makeEvent({ id: 'old', startDate: at(30) })], NOW);
    expect(sections.map((s) => s.id)).toEqual(['upcoming']);
  });
});
