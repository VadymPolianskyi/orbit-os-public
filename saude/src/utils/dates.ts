// Calendar-day helpers in local time (the suite runs in America/Sao_Paulo).
// Dates are 'YYYY-MM-DD' strings everywhere; never compared as Date objects.

import { locale } from '../i18n/lang';

const pad = (n: number) => String(n).padStart(2, '0');

export function toDay(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function parseDay(day: string): Date {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(day: string, n: number): string {
  const d = parseDay(day);
  d.setDate(d.getDate() + n);
  return toDay(d);
}

/** Whole calendar days from `from` to `to` (negative when `to` is earlier). */
export function daysBetween(from: string, to: string): number {
  return Math.round((parseDay(to).getTime() - parseDay(from).getTime()) / 86400000);
}

/** 'YYYY-MM' → last day of that month; 'YYYY-MM-DD' unchanged. */
export function endOfMonthDay(value: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const [y, m] = value.split('-').map(Number);
  return toDay(new Date(y, m, 0));
}

export function ageOn(birthYear: number | undefined, now: Date): number | undefined {
  return birthYear ? now.getFullYear() - birthYear : undefined;
}

/** 'YYYY-MM-DD' for display, in the UI language ('15/08/2027' / '08/15/2027'); 'YYYY-MM' → 'MM/YYYY'. */
export function formatDay(value: string): string {
  const [y, m, d] = value.split('-');
  if (!d) return `${m}/${y}`;
  return parseDay(value).toLocaleDateString(locale(), { day: '2-digit', month: '2-digit', year: 'numeric' });
}
