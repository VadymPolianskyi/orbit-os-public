import type { DateRange, EventItem } from '../types';
import type { TKey } from '../i18n';

const RANGE_DAYS: Partial<Record<DateRange, number>> = { week: 7, month: 30, quarter: 90 };

export function isWithinRange(event: EventItem, range: DateRange, now: Date = new Date()): boolean {
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  if (!event.startDate) return range === 'all'; // unparseable date — only shown under "Todos"

  const start = new Date(event.startDate);
  if (start < startOfToday) return false; // already happened — never show, regardless of range

  if (range === 'all') return true;

  if (range === 'today') {
    const endOfToday = new Date(startOfToday);
    endOfToday.setDate(endOfToday.getDate() + 1);
    return start < endOfToday;
  }

  const days = RANGE_DAYS[range] ?? 30;
  const end = new Date(startOfToday);
  end.setDate(end.getDate() + days);
  return start < end;
}

// Dictionary keys (dict/meta.ts); translate with t() when rendering.
export const DATE_RANGE_LABELS: Record<DateRange, TKey> = {
  today: 'range.today',
  week: 'range.week',
  month: 'range.month',
  quarter: 'range.quarter',
  all: 'range.all',
};
