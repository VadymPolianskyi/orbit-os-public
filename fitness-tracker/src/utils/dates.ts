import { format, startOfWeek, subDays } from 'date-fns';
import { enUS, ptBR } from 'date-fns/locale';
import { t, getLang } from '../i18n';

/** date-fns locale for the current language: month and weekday names follow it. */
export function dfLocale() {
  return getLang() === 'pt' ? ptBR : enUS;
}

/** format() for anything shown to people: the current language's month/weekday names. */
export function formatLocal(date: Date, pattern: string): string {
  return format(date, pattern, { locale: dfLocale() });
}

export function today(): string {
  return format(new Date(), 'yyyy-MM-dd');
}

export function weekStart(): string {
  return format(startOfWeek(new Date(), { weekStartsOn: 1 }), 'yyyy-MM-dd');
}

export function formatDate(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  return formatLocal(new Date(y, m - 1, d), t('dates.full'));
}

export function formatShort(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  return formatLocal(new Date(y, m - 1, d), t('dates.short'));
}

export function toDate(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(y, m - 1, d);
}

/**
 * Heading for a day group: "Today" / "Yesterday" for the recent ones people
 * actually think of by name, otherwise a weekday + date. The year only appears
 * when it isn't the current one, to keep the common case short.
 */
export function formatDayLabel(dateStr: string): string {
  if (dateStr === today()) return t('dates.today');
  const yesterday = format(subDays(new Date(), 1), 'yyyy-MM-dd');
  if (dateStr === yesterday) return t('dates.yesterday');
  const d = toDate(dateStr);
  return formatLocal(d, d.getFullYear() === new Date().getFullYear() ? t('dates.day') : t('dates.dayYear'));
}

/** "August 2026" — the separator shown when a list crosses into a new month. */
export function formatMonthLabel(dateStr: string): string {
  return formatLocal(toDate(dateStr), t('dates.month'));
}
