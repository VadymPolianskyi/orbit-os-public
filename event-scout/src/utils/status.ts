import type { EventStatus } from '../types';
import { t, type TKey } from '../i18n';

interface StatusMeta {
  labelKey: TKey;
  icon: string;
  color: string;
}

export const STATUS_META: Record<EventStatus, StatusMeta> = {
  interested: { labelKey: 'status.interested', icon: '❤️', color: '#db2777' },
  going: { labelKey: 'status.going', icon: '✅', color: '#2563eb' },
  visited: { labelKey: 'status.visited', icon: '🏁', color: '#16a34a' },
  dismissed: { labelKey: 'status.dismissed', icon: '🗑️', color: '#64748b' },
};

export const STATUSES = Object.keys(STATUS_META) as EventStatus[];

/** The status label in the current language; an unknown value shows as is. */
export function statusLabel(status: string): string {
  const meta = STATUS_META[status as EventStatus];
  return meta ? t(meta.labelKey) : status;
}
