import { getTodayISO } from './dateUtils';

/** The time now as HH:MM, in the local timezone. */
export function nowTime(): string {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/** Time to record for something dated `date`: now when that is today; any other day's time isn't known. */
export function timeFor(date: string | undefined): string | undefined {
  return date?.slice(0, 10) === getTodayISO() ? nowTime() : undefined;
}

/**
 * A copy of `list`, newest first by date, then time. Within a day, rows without a time
 * (logged before times were recorded) come after the timed ones; ties put the last
 * logged first, so `list` must be in the order it was logged.
 */
export function newestFirst<T>(list: readonly T[], when: (x: T) => { date: string; time?: string }): T[] {
  return list
    .map((x) => {
      const { date, time } = when(x);
      return { x, key: `${date.slice(0, 10)} ${time ?? ''}` };
    })
    .sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))
    .reverse()
    .map(({ x }) => x);
}
