import { locale, t, type TKey } from '../../i18n';
import { dicts } from '../../i18n';

/** The service's error code in words. */
export function errorText(code: string): string {
  const key = `error.${code}`;
  return key in dicts.en ? t(key as TKey) : t('error.OTHER');
}

export function partName(id: string): string {
  const key = `part.${id}`;
  return key in dicts.en ? t(key as TKey) : id;
}

// What people look for first; the service lists the folders by name.
const ORDER = ['sync', 'saude', 'events', 'backups', 'sync-manual-backups', 'fitness', 'mcp', 'ai'];
const place = (id: string) => (ORDER.includes(id) ? ORDER.indexOf(id) : ORDER.length);
export function inOrder<T extends { id: string }>(parts: T[]): T[] {
  return [...parts].sort((a, b) => place(a.id) - place(b.id));
}

/** "Today, 04:15" would need care around midnight; a short date and time never misleads. */
export function whenText(ms: number): string {
  return new Date(ms).toLocaleString(locale(), { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

export function weekdayName(day: number): string {
  return new Date(2026, 1, 1 + day).toLocaleDateString(locale(), { weekday: 'long' }); // 2026-02-01 is a Sunday
}
