import { addDays, format, parseISO } from 'date-fns';
import type { TimeEntry } from '../types';

/** 150 → "2h 30m", 45 → "45m", 120 → "2h", 0 → "0m". */
export function formatMinutes(minutes: number): string {
  const m = Math.max(0, Math.round(minutes));
  const h = Math.floor(m / 60);
  const rest = m % 60;
  if (h === 0) return `${rest}m`;
  return rest === 0 ? `${h}h` : `${h}h ${rest}m`;
}

/**
 * Turns the hours/minutes boxes of the log form into minutes. Blank counts as 0;
 * anything negative or not a number is invalid, as is a total of 0 — returns null.
 */
export function parseDuration(hours: string, minutes: string): number | null {
  const h = hours.trim() === '' ? 0 : Number(hours);
  const m = minutes.trim() === '' ? 0 : Number(minutes);
  if (!Number.isFinite(h) || !Number.isFinite(m) || h < 0 || m < 0) return null;
  const total = Math.round(h * 60 + m);
  return total > 0 ? total : null;
}

/** Minutes logged per day for the `days` days ending at `today` (oldest first), zeros included. */
export function dailyTotals(entries: TimeEntry[], days: number, today: string): { date: string; minutes: number }[] {
  const byDate = new Map<string, number>();
  for (const e of entries) byDate.set(e.date, (byDate.get(e.date) ?? 0) + e.minutes);
  const end = parseISO(today);
  return Array.from({ length: days }, (_, i) => {
    const date = format(addDays(end, i - (days - 1)), 'yyyy-MM-dd');
    return { date, minutes: byDate.get(date) ?? 0 };
  });
}

/** Entries newest day first (ties: most recently logged first). */
export function newestFirst(entries: TimeEntry[]): TimeEntry[] {
  return [...entries].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
}
