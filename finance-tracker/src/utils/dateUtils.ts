import { getDate, getMonth, getYear, getDaysInMonth, format, parseISO, isToday, isYesterday } from 'date-fns';
import { ptBR, enUS } from 'date-fns/locale';
import { t, getLang } from '../i18n';

export function getCurrentYearMonth(): { year: number; month: number } {
  const now = new Date();
  return { year: getYear(now), month: getMonth(now) + 1 };
}

export function getTodayDay(): number {
  return getDate(new Date());
}

/** Days left in (year, month), counting today — only meaningful when that month is the current one. */
export function daysRemainingInMonth(year: number, month: number): number {
  const totalDays = getDaysInMonth(new Date(year, month - 1));
  return totalDays - getTodayDay() + 1;
}

/** Today's date as YYYY-MM-DD in the *local* timezone. `toISOString()` would
 * give the UTC date — already "tomorrow" in Brazil after 21:00. */
export function getTodayISO(): string {
  return toLocalISODate(new Date());
}

export function toLocalISODate(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function monthsInYear(): number[] {
  return [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
}

export function yearRange(startYear = 2024, endYear?: number): number[] {
  const end = endYear ?? getYear(new Date()) + 2;
  const years: number[] = [];
  for (let y = startYear; y <= end; y++) years.push(y);
  return years;
}

/** "Today", "Yesterday", or "Tuesday, August 4" / "terça-feira, 4 de agosto" (adds the year only if not current). */
export function formatDayHeader(iso: string): string {
  const date = parseISO(iso);
  if (isToday(date)) return t('bdates.today');
  if (isYesterday(date)) return t('bdates.yesterday');
  const sameYear = getYear(date) === getYear(new Date());
  const pt = getLang() === 'pt';
  const pattern = pt
    ? sameYear ? "EEEE, d 'de' MMMM" : "EEEE, d 'de' MMMM 'de' yyyy" // i18n-ignore
    : sameYear ? 'EEEE, MMMM d' : 'EEEE, MMMM d, yyyy'; // i18n-ignore
  const label = format(date, pattern, { locale: pt ? ptBR : enUS });
  return label.charAt(0).toUpperCase() + label.slice(1);
}
