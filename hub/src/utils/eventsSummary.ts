import type { EventsSummary } from '../types';

export interface RawEvent {
  id: string;
  title: string;
  startDate: string | null;
  category: string;
  venue?: string;
  city: string;
  source?: string; // 'manual' for events the user added by hand in event-scout
}

// Mirrors event-scout's own EventStatus lifecycle. "Dismiss" is stored as a
// saved event with status 'dismissed', so status must be checked before
// counting anything as saved.
export type MyEventStatus = 'interested' | 'going' | 'visited' | 'dismissed';

export interface RawMyEvent extends RawEvent {
  savedAt: string;
  status?: MyEventStatus; // absent on pre-status records — the server treats those as 'interested'
}

const ACTIVE_STATUSES: MyEventStatus[] = ['interested', 'going'];

function isActive(e: RawMyEvent): boolean {
  return ACTIVE_STATUSES.includes(e.status ?? 'interested');
}

// Pure derivation of the dashboard's EventsSummary from event-scout's two
// endpoints — kept out of the hook so it can be tested without fetch.
export function deriveEventsSummary(
  eventsRes: { events: RawEvent[]; lastResearch: string | null },
  myEvents: RawMyEvent[],
  now: number
): EventsSummary {
  const saved = myEvents.filter(isActive);
  const upcoming = saved
    .filter((e) => e.startDate && new Date(e.startDate).getTime() >= now)
    .sort((a, b) => new Date(a.startDate!).getTime() - new Date(b.startDate!).getTime())
    .slice(0, 5)
    .map((e) => ({ id: e.id, title: e.title, startDate: e.startDate, category: e.category, venue: e.venue, city: e.city }));

  return {
    loaded: true,
    error: null,
    // /api/events returns manual events + research results; only the latter were "found"
    totalFound: eventsRes.events.filter((e) => e.source !== 'manual').length,
    savedCount: saved.length,
    upcomingSaved: upcoming,
    lastResearch: eventsRes.lastResearch,
  };
}
