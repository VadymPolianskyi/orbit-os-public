import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const { computeLearning, planFacets, facetUtility, feedbackEntry, entriesForStatusChange, appendFeedback, tasteValue } = require('../ranking/learning.js');
const { SEED_TAG_WEIGHTS } = require('../ranking/tags.js');
const { SEARCH_FACETS } = require('../sources/facets.js');

const NOW = new Date('2026-11-25T12:00:00Z');
const ev = (over = {}) => ({ id: 'e1', title: 'Jazz na orla', url: 'https://www.jazzinn.com.br/x', tags: ['jazz', 'sea'], facet: 'music', venue: 'Jazzinn', category: 'music', ...over });
const entry = (action, over = {}, opts = {}) => ({ ...feedbackEntry(ev(over), action, { now: NOW, ...opts }) });

describe('feedback entries', () => {
  it('snapshot only what learning needs, with the source host', () => {
    expect(entry('save', { distanceKm: 40 })).toEqual({
      eventId: 'e1', action: 'save', reason: undefined, title: 'Jazz na orla', category: 'music', tags: ['jazz', 'sea'],
      facet: 'music', venue: 'Jazzinn', source: 'jazzinn.com.br', distanceKm: 40, at: NOW.toISOString(),
    });
    expect(entry('save', { url: 'https://www.google.com/search?q=x' }).source).toBeUndefined();
    expect(entry('dismissed', {}, { reason: 'weird' }).reason).toBeUndefined();
  });

  it('only "not my type" (or no reason) counts against taste', () => {
    const d = (reason) => tasteValue({ action: 'dismissed', reason });
    expect(d('not_my_type')).toBe(-1.5);
    expect(d(undefined)).toBe(-0.75);
    for (const r of ['too_far', 'bad_date', 'already_know', 'bad_info']) expect(d(r)).toBe(0);
    expect(tasteValue({ action: 'visited' })).toBeGreaterThan(tasteValue({ action: 'going' }));
  });

  it('maps status changes to entries', () => {
    expect(entriesForStatusChange(ev(), undefined, 'interested').map((e) => e.action)).toEqual(['save']);
    expect(entriesForStatusChange(ev(), 'interested', 'going').map((e) => e.action)).toEqual(['going']);
    expect(entriesForStatusChange(ev(), 'going', 'visited').map((e) => e.action)).toEqual(['visited']);
    expect(entriesForStatusChange(ev(), undefined, 'dismissed', { reason: 'too_far' })[0].reason).toBe('too_far');
    expect(entriesForStatusChange(ev(), 'dismissed', 'interested')).toEqual([]);
    expect(entriesForStatusChange(ev(), 'going', 'going')).toEqual([]);
  });

  it('caps the log, dropping the oldest', () => {
    const big = Array.from({ length: 2000 }, (_, i) => ({ i }));
    const next = appendFeedback(big, [{ i: 'new' }]);
    expect(next).toHaveLength(2000);
    expect(next[0].i).toBe(1);
    expect(next.at(-1).i).toBe('new');
  });
});

describe('computeLearning', () => {
  it('starts from the seed taste with no feedback', () => {
    const l = computeLearning([], {}, NOW);
    expect(l.tagWeights.sea).toBe(SEED_TAG_WEIGHTS.sea);
    expect(l.tagWeights.funk).toBe(-3);
    expect(l.distanceToleranceKm).toBe(30);
    expect(l.memory).toEqual({ venues: [], sources: [], avoidTitles: [] });
  });

  it('moves tag weights with feedback, clipped to ±3, and applies manual bias', () => {
    const l = computeLearning([entry('visited', { tags: ['workshop'] }), entry('liked', { tags: ['workshop'] })], { manualTagBias: { tech: -1 } }, NOW);
    expect(l.tagWeights.workshop).toBeCloseTo(3, 5); // 0 + 0.6·3 + 0.6·2 = 3
    expect(l.tagWeights.tech).toBe(-0.5);
    const many = Array.from({ length: 20 }, () => entry('visited'));
    expect(computeLearning(many, {}, NOW).tagWeights.jazz).toBe(3);
  });

  it('decays old feedback (90-day half-life)', () => {
    const old = { ...entry('visited', { tags: ['workshop'] }), at: '2026-08-27T12:00:00Z' }; // 90 days earlier
    expect(computeLearning([old], {}, NOW).tagWeights.workshop).toBeCloseTo(0.9, 1);
  });

  it('tracks facet stats, liked venues/sources and rejected titles', () => {
    const l = computeLearning([
      entry('going'),
      entry('dismissed', { title: 'Baile funk', tags: ['funk'], facet: 'big_shows', venue: 'X' }, { reason: 'not_my_type' }),
      entry('dismissed', { facet: 'culture' }, { reason: 'bad_info' }),
      entry('dismissed', { facet: 'culture' }, { reason: 'bad_date' }),
    ], {}, NOW);
    expect(l.facetStats.music).toEqual({ pos: 2, neg: 0 });
    expect(l.facetStats.big_shows).toEqual({ pos: 0, neg: 1.5 });
    expect(l.facetStats.culture).toEqual({ pos: 0, neg: 0.5 });
    expect(l.memory).toEqual({ venues: ['Jazzinn'], sources: ['jazzinn.com.br'], avoidTitles: ['Baile funk'] });
  });

  it('learns a distance tolerance from "too far" and from liked far-away events', () => {
    const far = computeLearning([entry('dismissed', { distanceKm: 25 }, { reason: 'too_far' })], {}, NOW);
    expect(far.distanceToleranceKm).toBe(20);
    const near = computeLearning([entry('save', { distanceKm: 90 })], {}, NOW);
    expect(near.distanceToleranceKm).toBe(90);
  });
});

describe('facet planning', () => {
  const seq = (...values) => { let i = 0; return () => values[i++ % values.length]; };

  it('utility starts at the prior and moves with evidence', () => {
    const f = { id: 'music', prior: 0.7 };
    expect(facetUtility(f, {})).toBeCloseTo(0.7);
    expect(facetUtility(f, { music: { pos: 0, neg: 12 } })).toBeCloseTo(0.175);
  });

  it('always includes "always" facets and fills the rest of the budget by sampled utility', () => {
    const plan = planFacets(SEARCH_FACETS, {}, { budget: 7, rng: () => 0.5 }).map((f) => f.id);
    expect(plan).toHaveLength(7);
    expect(plan).toContain('explore');
    // With no noise: the six highest priors.
    expect(plan.slice(0, 6)).toEqual(['sea_sunset', 'music', 'festivals_public', 'stage', 'big_shows', 'regional']);
  });

  it('a facet the user keeps rejecting loses its slot; noise can still give low ones a turn', () => {
    const stats = { sea_sunset: { pos: 0, neg: 20 } };
    expect(planFacets(SEARCH_FACETS, stats, { budget: 7, rng: () => 0.5 }).map((f) => f.id)).not.toContain('sea_sunset');
    // A lucky draw for "sports" (prior 0.3) and unlucky ones for the rest.
    const rng = seq(...SEARCH_FACETS.filter((f) => !f.always).map((f) => (f.id === 'sports' ? 1 : 0)));
    expect(planFacets(SEARCH_FACETS, {}, { budget: 7, rng }).map((f) => f.id)).toContain('sports');
  });
});
