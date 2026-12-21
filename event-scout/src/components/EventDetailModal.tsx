import { useEffect, useRef } from 'react';
import { CalendarPlus, ExternalLink, Heart, Loader2, MapPin, Sparkles, Ticket, X } from 'lucide-react';
import type { DismissReason, EventItem, EventStatus } from '../types';
import { CATEGORY_META, categoryLabel } from '../utils/categories';
import { t } from '../i18n';
import { STATUS_META, statusLabel } from '../utils/status';
import { buildGoogleCalendarUrl } from '../utils/googleCalendar';
import { tagMeta } from '../utils/tags';
import { imageKindLabel, useEventImage } from '../hooks/useEventImage';
import { DismissMenu } from './DismissMenu';
import { EventAiNote } from './EventAiNote';
import { distanceLabel, eventLinkLabel, scoreTone } from '../utils/eventDisplay';

interface Props {
  event: EventItem;
  status?: EventStatus;
  onClose: () => void;
  onToggleSave: () => void;
  onDismiss: (reason?: DismissReason) => void;
}

function mapsUrl(event: EventItem) {
  const q = [event.venue, event.city, event.uf].filter(Boolean).join(', ');
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;
}

// Everything about one event on one screen: a big picture (real photo, or an
// AI illustration generated right away), "como vai ser", why it fits, and the
// actions. Opened by clicking a card's image or title.
export function EventDetailModal({ event, status, onClose, onToggleSave, onDismiss }: Props) {
  const meta = CATEGORY_META[event.category] ?? CATEGORY_META.other;
  const imageRef = useRef<HTMLDivElement>(null);
  const image = useEventImage(event, imageRef, { eager: true });
  const imageLabel = imageKindLabel(image.kind);
  const isSaved = status !== undefined && status !== 'dismissed';
  const heartLocked = status === 'going' || status === 'visited';
  const distance = distanceLabel(event);

  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', esc);
    return () => document.removeEventListener('keydown', esc);
  }, [onClose]);

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50" onClick={onClose}>
      <div
        role="dialog"
        aria-label={event.title}
        className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-xl max-w-2xl w-full max-h-[92vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div ref={imageRef} className="relative aspect-video bg-slate-100 dark:bg-slate-800 rounded-t-2xl overflow-hidden">
          {image.src ? (
            <img src={image.src} alt={event.title} className="w-full h-full object-cover" onError={image.onError} />
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center gap-2 text-5xl">
              {meta.icon}
              {image.generating && (
                <span className="flex items-center gap-1.5 text-xs text-slate-400 dark:text-slate-500">
                  <Loader2 size={13} className="animate-spin" /> {t('event.creatingIllustrationLong')}
                </span>
              )}
            </div>
          )}
          <button
            onClick={onClose}
            aria-label={t('common.close')}
            className="absolute top-3 right-3 p-1.5 rounded-full bg-black/50 text-white hover:bg-black/70 transition-colors"
          >
            <X size={16} />
          </button>
          {imageLabel && (
            <span className="absolute bottom-3 right-3 text-[11px] font-medium px-2 py-0.5 rounded bg-black/55 text-white">
              {image.kind === 'commons' && event.imageCredit ? (
                <a href={event.imageCredit} target="_blank" rel="noopener noreferrer" className="underline">
                  {imageLabel} · Wikimedia
                </a>
              ) : (
                imageLabel
              )}
            </span>
          )}
          {typeof event.score === 'number' && (
            <span className={`absolute bottom-3 left-3 text-sm font-semibold px-2.5 py-1 rounded-full shadow ${scoreTone(event.score)}`}>
              {t('event.score', { score: event.score })}
            </span>
          )}
        </div>

        <div className="p-5 space-y-4">
          <div>
            <p className="text-xs font-medium mb-1" style={{ color: meta.color }}>
              {meta.icon} {categoryLabel(event.category)}
              {status && <span className="ml-2 text-slate-500 dark:text-slate-400">{STATUS_META[status].icon} {statusLabel(status)}</span>}
            </p>
            <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100 leading-snug">{event.title}</h2>
            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-slate-500 dark:text-slate-400">
              <span>🗓️ {event.dateLabel || t('event.dateTbc')}</span>
              <a href={mapsUrl(event)} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 hover:text-indigo-600 hover:dark:text-indigo-400">
                <MapPin size={13} /> {[event.venue, `${event.city}, ${event.uf}`].filter(Boolean).join(' — ')}
                {distance && <span className="text-amber-600 dark:text-amber-400"> · {distance}</span>}
              </a>
              {event.price && (
                <span className="flex items-center gap-1">
                  <Ticket size={13} /> {event.price.isFree ? t('event.free') : event.price.label || t('event.paid')}
                </span>
              )}
            </div>
          </div>

          {event.tags && event.tags.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {event.tags.map((tag) => (
                <span
                  key={tag}
                  className={`text-xs px-2 py-0.5 rounded-full ${
                    event.matchTags?.includes(tag)
                      ? 'bg-indigo-50 dark:bg-indigo-400/10 text-indigo-700 dark:text-indigo-300'
                      : 'bg-slate-50 dark:bg-slate-800/60 text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {tagMeta(tag).icon} {tagMeta(tag).label}
                </span>
              ))}
            </div>
          )}

          {event.vibe && (
            <div className="rounded-xl bg-amber-50/70 dark:bg-amber-400/5 border border-amber-100 dark:border-amber-400/20 p-3">
              <p className="text-xs font-semibold text-amber-700 dark:text-amber-300 mb-1">{t('event.whatItsLike')}</p>
              <p className="text-sm text-slate-700 dark:text-slate-200 italic">{event.vibe}</p>
            </div>
          )}

          {(event.fitReason || event.whyAttend) && (
            <p className="flex items-start gap-1.5 text-sm text-indigo-600 dark:text-indigo-400">
              <Sparkles size={14} className="flex-shrink-0 mt-0.5" />
              <span>
                {event.fitReason}
                {event.fitReason && event.whyAttend ? ' ' : ''}
                {event.whyAttend && <span className="text-slate-500 dark:text-slate-400">{event.whyAttend}</span>}
              </span>
            </p>
          )}

          {event.description && <p className="text-sm text-slate-600 dark:text-slate-300">{event.description}</p>}

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              onClick={() => !heartLocked && onToggleSave()}
              className={`flex items-center gap-1.5 text-sm font-medium px-3 py-2 rounded-xl transition-colors ${
                isSaved ? 'bg-rose-500 text-white hover:bg-rose-600' : 'bg-rose-50 dark:bg-rose-400/10 text-rose-600 dark:text-rose-400 hover:bg-rose-100 hover:dark:bg-rose-400/20'
              } ${heartLocked ? 'opacity-60 cursor-default' : ''}`}
            >
              <Heart size={15} fill={isSaved ? 'currentColor' : 'none'} /> {isSaved ? t('event.saved') : t('event.save')}
            </button>
            <a
              href={event.url}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-1.5 text-sm font-medium px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 hover:dark:bg-slate-800/50 transition-colors"
            >
              <ExternalLink size={14} /> {eventLinkLabel(event)}
            </a>
            <a
              href={buildGoogleCalendarUrl(event)}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-1.5 text-sm font-medium px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 hover:dark:bg-slate-800/50 transition-colors"
            >
              <CalendarPlus size={14} /> {t('event.calendar')}
            </a>
            {status !== 'dismissed' && (
              <div className="ml-auto">
                <DismissMenu look="pill" onDismiss={onDismiss} />
              </div>
            )}
          </div>

          <EventAiNote key={event.id} eventId={event.id} />
        </div>
      </div>
    </div>
  );
}
