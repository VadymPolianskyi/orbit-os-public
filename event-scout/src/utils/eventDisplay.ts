import type { EventItem } from '../types';
import { t } from '../i18n';

// Colour of the "NN% for you" badge.
export function scoreTone(score: number) {
  if (score >= 80) return 'bg-emerald-500 text-white';
  if (score >= 60) return 'bg-indigo-500 text-white';
  return 'bg-slate-700/80 text-white';
}

// "45 km" for events outside the search area; nothing for local ones.
export function distanceLabel(event: EventItem) {
  return typeof event.distanceKm === 'number' && event.distanceKm > 0 ? `${event.distanceKm} km` : null;
}

// The event link is a Google search when the source had no real page for it,
// or its page turned out to be dead (the server keeps the bad one as brokenUrl).
// Say so on the button instead of promising "the event" and landing on Google.
export function eventLinkLabel(event: Pick<EventItem, 'url'>) {
  return event.url.startsWith('https://www.google.com/search') ? t('event.searchGoogle') : t('event.view');
}
