import { locale } from '../../i18n';

/** "Mar" / "mar." for month 1–12, in the current language. */
export function shortMonth(month: number): string {
  return new Date(Date.UTC(2000, month - 1, 15)).toLocaleDateString(locale(), { month: 'short', timeZone: 'UTC' });
}
