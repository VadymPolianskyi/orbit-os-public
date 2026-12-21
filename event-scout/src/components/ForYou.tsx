import { useMemo } from 'react';
import type { DismissReason, EventItem, EventStatus } from '../types';
import { buildForYouSections } from '../utils/forYou';
import { EventCard } from './EventCard';
import { t } from '../i18n';

interface Props {
  events: EventItem[];
  statusById: Map<string, EventStatus>;
  onToggleSave: (event: EventItem) => void;
  onDismiss: (event: EventItem, reason?: DismissReason) => void;
  onOpen: (event: EventItem) => void;
  hasResearch: boolean;
}

export function ForYou({ events, statusById, onToggleSave, onDismiss, onOpen, hasResearch }: Props) {
  const sections = useMemo(() => buildForYouSections(events), [events]);

  if (sections.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center text-center py-16 px-4">
        <div className="text-4xl mb-3">{hasResearch ? '🧭' : '🔍'}</div>
        <h3 className="text-slate-700 dark:text-slate-200 font-semibold">
          {hasResearch ? t('forYou.empty.title') : t('app.empty.noSearch.title')}
        </h3>
        <p className="text-slate-400 dark:text-slate-500 text-sm mt-1 max-w-sm">
          {hasResearch
            ? t('forYou.empty.text')
            : t('forYou.noSearch.text')}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {sections.map((s) => (
        <section key={s.id}>
          <div className="flex items-baseline gap-2 mb-3">
            <h2 className="text-lg font-bold text-slate-800 dark:text-slate-100">{s.title}</h2>
            <span className="text-xs text-slate-400 dark:text-slate-500">{s.subtitle}</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {s.events.map((event) => (
              <EventCard
                key={event.id}
                event={event}
                status={statusById.get(event.id)}
                onToggleSave={() => onToggleSave(event)}
                onDismiss={(reason) => onDismiss(event, reason)}
                onOpen={() => onOpen(event)}
              />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
