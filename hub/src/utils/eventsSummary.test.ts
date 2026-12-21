import { describe, expect, it } from 'vitest';
import { deriveEventsSummary, type RawEvent, type RawMyEvent } from './eventsSummary';

const NOW = new Date('2026-09-22T12:00:00-03:00').getTime();

function ev(id: string, startDate: string | null, extra: Partial<RawEvent & { source: string }> = {}): RawEvent {
  return { id, title: `Event ${id}`, startDate, category: 'music', city: 'Florianópolis', ...extra };
}

function mine(id: string, startDate: string | null, status?: string): RawMyEvent {
  return { ...ev(id, startDate), savedAt: '2026-09-01T00:00:00Z', ...(status ? { status } : {}) } as RawMyEvent;
}

describe('deriveEventsSummary', () => {
  it('ignores dismissed (and visited) saved events for savedCount and upcomingSaved', () => {
    const res = deriveEventsSummary(
      { events: [], lastResearch: null },
      [
        mine('a', '2026-09-25T20:00:00Z', 'dismissed'),
        mine('b', '2026-09-26T20:00:00Z', 'interested'),
        mine('c', '2026-09-27T20:00:00Z', 'going'),
        mine('d', '2026-09-28T20:00:00Z', 'visited'),
      ],
      NOW
    );
    expect(res.savedCount).toBe(2);
    expect(res.upcomingSaved.map((e) => e.id)).toEqual(['b', 'c']);
  });

  it('treats a legacy record without status as interested', () => {
    const res = deriveEventsSummary({ events: [], lastResearch: null }, [mine('a', '2026-09-25T20:00:00Z')], NOW);
    expect(res.savedCount).toBe(1);
    expect(res.upcomingSaved).toHaveLength(1);
  });

  it('leaves manual events out of totalFound', () => {
    const res = deriveEventsSummary(
      { events: [ev('manual-1', null, { source: 'manual' }), ev('x', null, { source: 'gemini-search' }), ev('y', null)], lastResearch: '2026-09-20T10:00:00Z' },
      [],
      NOW
    );
    expect(res.totalFound).toBe(2);
    expect(res.lastResearch).toBe('2026-09-20T10:00:00Z');
  });

  it('keeps only future-dated events, sorted ascending, capped at 5', () => {
    const res = deriveEventsSummary(
      { events: [], lastResearch: null },
      [
        mine('past', '2026-09-01T20:00:00Z', 'going'),
        mine('nodate', null, 'interested'),
        mine('e6', '2026-10-06T20:00:00Z'),
        mine('e2', '2026-10-02T20:00:00Z'),
        mine('e4', '2026-10-04T20:00:00Z'),
        mine('e1', '2026-10-01T20:00:00Z'),
        mine('e5', '2026-10-05T20:00:00Z'),
        mine('e3', '2026-10-03T20:00:00Z'),
      ],
      NOW
    );
    expect(res.upcomingSaved.map((e) => e.id)).toEqual(['e1', 'e2', 'e3', 'e4', 'e5']);
    // savedCount counts every active record, dated or not, past or future
    expect(res.savedCount).toBe(8);
    expect(res.upcomingSaved[0]).toEqual({
      id: 'e1', title: 'Event e1', startDate: '2026-10-01T20:00:00Z', category: 'music', venue: undefined, city: 'Florianópolis',
    });
  });

  it('marks the summary loaded with no error', () => {
    const res = deriveEventsSummary({ events: [], lastResearch: null }, [], NOW);
    expect(res).toMatchObject({ loaded: true, error: null, totalFound: 0, savedCount: 0, upcomingSaved: [] });
  });
});
