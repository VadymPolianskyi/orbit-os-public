import { MapPin } from 'lucide-react';
import type { EventsSummary } from '../../types';
import { locale, t } from '../../i18n';

function dateChip(iso: string | null): { day: string; month: string; weekday: string } | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return {
    day: String(d.getDate()),
    month: d.toLocaleDateString(locale(), { month: 'short' }).replace('.', ''),
    weekday: d.toLocaleDateString(locale(), { weekday: 'short' }).replace('.', ''),
  };
}

/** The next saved events, as date chips. */
export function EventsList({ events }: { events: EventsSummary }) {
  const next = events.upcomingSaved.slice(0, 4);
  if (next.length === 0) {
    return (
      <p className="text-sm text-slate-500 dark:text-slate-400">
        {t('events.none')}
        {events.totalFound > 0 ? t('events.waiting', { count: events.totalFound }) : ''}
      </p>
    );
  }
  return (
    <ul className="space-y-2.5">
      {next.map((e) => {
        const d = dateChip(e.startDate);
        return (
          <li key={e.id} className="flex items-center gap-3">
            <div className="w-12 flex-shrink-0 rounded-xl bg-fuchsia-50 dark:bg-fuchsia-400/10 text-fuchsia-700 dark:text-fuchsia-200 text-center py-1.5">
              <div className="text-[10px] uppercase leading-none">{d?.month ?? '—'}</div>
              <div className="text-lg font-bold leading-tight">{d?.day ?? '?'}</div>
            </div>
            <div className="min-w-0">
              <p className="text-sm font-medium text-slate-800 dark:text-slate-100 truncate">{e.title}</p>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate flex items-center gap-1">
                {d && <span className="capitalize">{d.weekday}</span>}
                {(e.venue || e.city) && (
                  <>
                    <MapPin size={11} className="flex-shrink-0" /> {[e.venue, e.city].filter(Boolean).join(', ')}
                  </>
                )}
              </p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
