import type { EventItem } from '../types';
import { t } from '../i18n';

const DEFAULT_DURATION_MS = 2 * 60 * 60 * 1000; // 2h — sources never give an end time

function formatGCalDate(d: Date): string {
  return d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
}

// One-click "quick add" link — no OAuth/API credentials needed. Opens
// calendar.google.com prefilled; the user reviews and clicks Save themselves.
export function buildGoogleCalendarUrl(event: EventItem): string {
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: event.title,
    details: `${event.url}\n\n${t('event.gcalDetails', { source: event.source })}`,
  });

  const location = [event.venue, event.city, event.uf].filter(Boolean).join(', ');
  if (location) params.set('location', location);

  if (event.startDate) {
    const start = new Date(event.startDate);
    const end = new Date(start.getTime() + DEFAULT_DURATION_MS);
    params.set('dates', `${formatGCalDate(start)}/${formatGCalDate(end)}`);
  }

  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}
