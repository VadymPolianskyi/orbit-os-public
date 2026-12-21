import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const { scoreEvent, learnedScore } = require('../ranking/score.js');
const { computeLearning } = require('../ranking/learning.js');
const { FACETS_BY_ID } = require('../sources/facets.js');

const L = computeLearning([], {});
const ev = (over = {}) => ({ id: 'x', title: 'X', url: 'https://x.example/e', tags: [], ...over });

describe('score', () => {
  it('ranks what the user said they love above what they said they hate', () => {
    const sunset = scoreEvent(ev({ tags: ['sunset', 'sea', 'jazz'] }), L, FACETS_BY_ID).score;
    const tech = scoreEvent(ev({ tags: ['tech', 'workshop'] }), L, FACETS_BY_ID).score;
    const funk = scoreEvent(ev({ tags: ['funk', 'nightlife'] }), L, FACETS_BY_ID).score;
    expect(sunset).toBeGreaterThan(tech);
    expect(tech).toBeGreaterThan(funk);
  });

  it('blends the curation fit half-and-half with the learned score', () => {
    const e = ev({ tags: ['jazz'] });
    const learned = learnedScore(e, L, FACETS_BY_ID);
    expect(scoreEvent({ ...e, fit: 100 }, L, FACETS_BY_ID).score).toBe(Math.round(50 + learned / 2));
    expect(scoreEvent({ ...e, fit: 0 }, L, FACETS_BY_ID).score).toBe(Math.round(learned / 2));
  });

  it('penalises everyday events beyond the tolerance, but not festivals/big shows within 150 km', () => {
    const near = learnedScore(ev({ tags: ['theater'], distanceKm: 10 }), L);
    const far = learnedScore(ev({ tags: ['theater'], distanceKm: 90 }), L);
    expect(far).toBeLessThan(near - 10);
    const fest = (d) => learnedScore(ev({ tags: ['festival'], distanceKm: d }), L);
    expect(fest(120)).toBe(fest(0));
    expect(fest(250)).toBeLessThan(fest(0));
  });

  it('rewards a real page, a photo and free entry; a Google fallback link scores lower', () => {
    const base = learnedScore(ev({ tags: ['culture'] }), L);
    expect(learnedScore(ev({ tags: ['culture'], url: 'https://www.google.com/search?q=x' }), L)).toBe(base - 3);
    expect(learnedScore(ev({ tags: ['culture'], imageUrl: 'https://i' }), L)).toBe(base + 2);
    expect(learnedScore(ev({ tags: ['culture'], price: { isFree: true } }), L)).toBe(base + 3);
  });

  it('uses the facet track record', () => {
    const good = computeLearning(Array.from({ length: 6 }, (_, i) => ({ eventId: `${i}`, action: 'going', tags: [], facet: 'culture', at: new Date().toISOString() })));
    expect(learnedScore(ev({ facet: 'culture' }), good, FACETS_BY_ID)).toBeGreaterThan(learnedScore(ev({ facet: 'culture' }), L, FACETS_BY_ID));
  });

  it('returns the strongest liked tags as match chips', () => {
    expect(scoreEvent(ev({ tags: ['tech', 'jazz', 'sunset', 'free', 'sea'] }), L).matchTags).toEqual(['jazz', 'sunset', 'sea']);
  });

  it('always stays within 0–100', () => {
    const worst = computeLearning([], { manualTagBias: { funk: -3 } });
    expect(scoreEvent(ev({ tags: ['funk'], distanceKm: 900, url: 'https://www.google.com/search?q=x', fit: -40 }), worst).score).toBe(0);
    expect(scoreEvent(ev({ tags: ['sea'], fit: 400 }), L).score).toBeLessThanOrEqual(100);
  });
});
