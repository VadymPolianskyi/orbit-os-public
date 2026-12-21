import type { EventItem } from '../types';
import { t } from '../i18n';

export interface ForYouSection {
  id: 'soon' | 'upcoming' | 'trip';
  title: string;
  subtitle: string;
  events: EventItem[];
}

// Below this the event isn't a "pick" — it's still in the Eventos/Atividades tabs.
export const MIN_SCORE = 45;
const TRIP_KM = 30; // beyond this, an event is "worth the trip" rather than local
const HORIZON_DAYS = 60;
const LIMITS = { soon: 12, upcoming: 16, trip: 8 };

const DAY = 24 * 60 * 60 * 1000;
const scoreOf = (e: EventItem) => e.score ?? 50; // older data without scores stays visible
const byScore = (a: EventItem, b: EventItem) => scoreOf(b) - scoreOf(a);

// End of the coming Sunday (local time) — "até domingo". On a Sunday, that's tonight.
export function endOfWeekend(now: Date): Date {
  const end = new Date(now);
  end.setHours(23, 59, 59, 999);
  end.setDate(end.getDate() + ((7 - end.getDay()) % 7));
  return end;
}

/**
 * The "Para você" tab: the best-scoring upcoming events across both kinds,
 * split into what's coming up until Sunday, the next weeks, and the regional
 * picks that are worth the drive. Each event appears in at most one section.
 */
export function buildForYouSections(events: EventItem[], now = new Date()): ForYouSection[] {
  const weekendEnd = endOfWeekend(now).getTime();
  const horizon = now.getTime() + HORIZON_DAYS * DAY;
  const start = now.getTime() - 6 * 60 * 60 * 1000; // started a few hours ago still counts

  const candidates = events.filter((e) => {
    if (scoreOf(e) < MIN_SCORE) return false;
    if (!e.startDate) return true;
    const t = new Date(e.startDate).getTime();
    return t >= start && t <= horizon;
  });

  const isTrip = (e: EventItem) => (e.distanceKm ?? 0) > TRIP_KM || e.facet === 'regional';
  const trip = candidates.filter(isTrip).sort(byScore).slice(0, LIMITS.trip);
  const local = candidates.filter((e) => !isTrip(e));
  const soon = local
    .filter((e) => e.startDate && new Date(e.startDate).getTime() <= weekendEnd)
    .sort(byScore)
    .slice(0, LIMITS.soon);
  const soonIds = new Set(soon.map((e) => e.id));
  const upcoming = local.filter((e) => !soonIds.has(e.id)).sort(byScore).slice(0, LIMITS.upcoming);

  return [
    { id: 'soon' as const, title: t('forYou.soon.title'), subtitle: t('forYou.soon.subtitle'), events: soon },
    { id: 'upcoming' as const, title: t('forYou.upcoming.title'), subtitle: t('forYou.upcoming.subtitle'), events: upcoming },
    { id: 'trip' as const, title: t('forYou.trip.title'), subtitle: t('forYou.trip.subtitle'), events: trip },
  ].filter((s) => s.events.length > 0);
}
