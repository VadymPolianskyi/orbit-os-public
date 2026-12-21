import { describe, expect, it } from 'vitest';
import { categoryBreakdown, countByStatus } from './stats';
import { makeMyEvent } from '../test/fixtures';

describe('countByStatus', () => {
  it('starts every status at zero', () => {
    expect(countByStatus([])).toEqual({ interested: 0, going: 0, visited: 0, dismissed: 0 });
  });

  it('counts each status', () => {
    const events = [
      makeMyEvent({ id: 'a', status: 'visited' }),
      makeMyEvent({ id: 'b', status: 'visited' }),
      makeMyEvent({ id: 'c', status: 'dismissed' }),
      makeMyEvent({ id: 'd', status: 'going' }),
    ];
    expect(countByStatus(events)).toEqual({ interested: 0, going: 1, visited: 2, dismissed: 1 });
  });
});

describe('categoryBreakdown', () => {
  it('returns rows in the given category order, skipping empty categories', () => {
    const events = [
      makeMyEvent({ id: 'a', category: 'theater', status: 'visited' }),
      makeMyEvent({ id: 'b', category: 'music', status: 'dismissed' }),
      makeMyEvent({ id: 'c', category: 'music', status: 'visited' }),
      makeMyEvent({ id: 'd', category: 'music', status: 'interested' }),
    ];
    expect(categoryBreakdown(events, ['music', 'sports', 'theater'])).toEqual([
      { category: 'music', visited: 1, dismissed: 1, total: 3 },
      { category: 'theater', visited: 1, dismissed: 0, total: 1 },
    ]);
  });

  it('ignores events whose category is not in the list', () => {
    expect(categoryBreakdown([makeMyEvent({ category: 'tour' })], ['music'])).toEqual([]);
  });
});
