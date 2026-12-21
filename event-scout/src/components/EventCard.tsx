import { useRef } from 'react';
import { Heart, ExternalLink, CalendarPlus, MapPin, Sparkles, Trash2, RotateCcw, Ticket, ThumbsUp, ThumbsDown, Loader2 } from 'lucide-react';
import type { DismissReason, EventItem, EventStatus } from '../types';
import { CATEGORY_META, categoryLabel } from '../utils/categories';
import { t } from '../i18n';
import { STATUS_META, statusLabel } from '../utils/status';
import { buildGoogleCalendarUrl } from '../utils/googleCalendar';
import { cardTags, tagMeta } from '../utils/tags';
import { imageKindLabel, useEventImage } from '../hooks/useEventImage';
import { DismissMenu } from './DismissMenu';
import { distanceLabel, eventLinkLabel, scoreTone } from '../utils/eventDisplay';

interface Props {
  event: EventItem;
  status?: EventStatus;
  rating?: 'liked' | 'disliked';
  onToggleSave: () => void;
  onDismiss?: (reason?: DismissReason) => void;
  onChangeStatus?: (status: EventStatus) => void;
  onDelete?: () => void;
  onRate?: (liked: boolean | null) => void;
  onOpen?: () => void;
  variant?: 'discover' | 'mine';
}

export function EventCard({ event, status, rating, onToggleSave, onDismiss, onChangeStatus, onDelete, onRate, onOpen, variant = 'discover' }: Props) {
  const meta = CATEGORY_META[event.category] ?? CATEGORY_META.other;
  const isSaved = status !== undefined && status !== 'dismissed';
  const heartLocked = status === 'going' || status === 'visited';
  const imageRef = useRef<HTMLDivElement>(null);
  const image = useEventImage(event, imageRef);
  const imageLabel = imageKindLabel(image.kind);
  const chips = cardTags(event.tags, event.matchTags);
  const distance = distanceLabel(event);
  const blurb = event.vibe || event.description;

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl overflow-hidden flex flex-col group hover:shadow-md transition-shadow">
      <div
        ref={imageRef}
        className={`relative h-44 bg-slate-100 dark:bg-slate-800 ${onOpen ? 'cursor-pointer' : ''}`}
        onClick={onOpen}
      >
        {image.src ? (
          <img
            src={image.src}
            alt={event.title}
            className="w-full h-full object-cover"
            loading="lazy"
            // Hotlink protection / expired links: fall back to an illustration
            // (or the category icon) instead of a broken-image overlay.
            onError={image.onError}
          />
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center gap-1 text-3xl">
            {meta.icon}
            {image.generating && (
              <span className="flex items-center gap-1 text-[11px] text-slate-400 dark:text-slate-500">
                <Loader2 size={11} className="animate-spin" /> {t('event.creatingIllustration')}
              </span>
            )}
          </div>
        )}
        <span
          className="absolute top-2 left-2 text-xs font-medium px-2 py-0.5 rounded-full text-white shadow-sm"
          style={{ backgroundColor: meta.color }}
        >
          {meta.icon} {categoryLabel(event.category)}
        </span>

        {variant === 'discover' && typeof event.score === 'number' && (
          <span
            title={t('event.scoreTitle')}
            className={`absolute bottom-2 left-2 text-xs font-semibold px-2 py-0.5 rounded-full shadow-sm ${scoreTone(event.score)}`}
          >
            {t('event.score', { score: event.score })}
          </span>
        )}
        {imageLabel && (
          <span className="absolute bottom-2 right-2 text-[10px] font-medium px-1.5 py-0.5 rounded bg-black/55 text-white">
            {imageLabel}
          </span>
        )}

        {variant === 'discover' && (
          <div className="absolute top-2 right-2 flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
            {onDismiss && <DismissMenu onDismiss={onDismiss} />}
            <button
              onClick={() => {
                if (heartLocked) return;
                onToggleSave();
              }}
              title={isSaved ? t('event.unsave') : t('event.save')}
              className={`p-1.5 rounded-full shadow-sm transition-colors ${
                isSaved ? 'bg-rose-500 text-white' : 'bg-white/90 dark:bg-slate-900/90 text-slate-500 dark:text-slate-400 hover:text-rose-500 hover:dark:text-rose-400'
              } ${heartLocked ? 'opacity-60 cursor-default' : ''}`}
            >
              <Heart size={15} fill={isSaved ? 'currentColor' : 'none'} />
            </button>
          </div>
        )}

        {variant === 'mine' && status && (
          <span
            className="absolute top-2 right-2 text-xs font-medium px-2 py-0.5 rounded-full text-white shadow-sm"
            style={{ backgroundColor: STATUS_META[status].color }}
          >
            {STATUS_META[status].icon} {statusLabel(status)}
          </span>
        )}
      </div>

      <div className="p-3.5 flex flex-col gap-1.5 flex-1">
        <h3
          className={`text-sm font-semibold text-slate-800 dark:text-slate-100 leading-snug line-clamp-2 ${onOpen ? 'cursor-pointer hover:text-indigo-600 hover:dark:text-indigo-400' : ''}`}
          onClick={onOpen}
        >
          {event.title}
        </h3>

        {(event.venue || distance) && (
          <p className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1">
            <MapPin size={11} className="flex-shrink-0" />
            <span className="truncate">
              {[event.venue, `${event.city}, ${event.uf}`].filter(Boolean).join(' — ')}
              {distance && <span className="text-amber-600 dark:text-amber-400"> · {distance}</span>}
            </span>
          </p>
        )}

        <div className="flex items-center gap-2 flex-wrap">
          <p className="text-xs text-slate-400 dark:text-slate-500">{event.dateLabel || t('event.dateTbc')}</p>
          {event.price && (
            <p
              className={`text-xs font-medium flex items-center gap-1 w-fit px-1.5 py-0.5 rounded ${
                event.price.isFree ? 'text-green-700 dark:text-green-400 bg-green-50 dark:bg-green-400/10' : 'text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/50'
              }`}
            >
              <Ticket size={11} className="flex-shrink-0" />
              {event.price.isFree ? t('event.free') : event.price.label || t('event.paid')}
            </p>
          )}
        </div>

        {chips.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {chips.map((tag) => (
              <span
                key={tag}
                className={`text-[11px] px-1.5 py-0.5 rounded-full ${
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

        {(event.fitReason || event.whyAttend) && (
          <p className="flex items-start gap-1 text-xs text-indigo-600 dark:text-indigo-400 line-clamp-2">
            <Sparkles size={11} className="flex-shrink-0 mt-0.5" />
            <span>{event.fitReason || event.whyAttend}</span>
          </p>
        )}

        {blurb && (
          <p className={`text-xs text-slate-500 dark:text-slate-400 line-clamp-3 ${event.vibe ? 'italic' : ''}`}>{blurb}</p>
        )}

        {variant === 'mine' && status && (
          <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
            {status === 'interested' && (
              <button
                onClick={() => onChangeStatus?.('going')}
                className="text-xs font-medium px-2 py-1 rounded-lg bg-blue-50 dark:bg-blue-400/10 text-blue-600 dark:text-blue-400 hover:bg-blue-100 hover:dark:bg-blue-400/20 transition-colors"
              >
                {t('event.markGoing')}
              </button>
            )}
            {status === 'going' && (
              <button
                onClick={() => onChangeStatus?.('visited')}
                className="text-xs font-medium px-2 py-1 rounded-lg bg-green-50 dark:bg-green-400/10 text-green-600 dark:text-green-400 hover:bg-green-100 hover:dark:bg-green-400/20 transition-colors"
              >
                {t('event.markWent')}
              </button>
            )}
            {status === 'visited' && onRate && (
              <span className="flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
                {t('event.likedIt')}
                <button
                  title={t('event.liked')}
                  onClick={() => onRate(rating === 'liked' ? null : true)}
                  className={`p-1 rounded-lg transition-colors ${rating === 'liked' ? 'bg-green-500 text-white' : 'hover:bg-green-50 hover:dark:bg-green-400/10 text-green-600 dark:text-green-400'}`}
                >
                  <ThumbsUp size={13} />
                </button>
                <button
                  title={t('event.disliked')}
                  onClick={() => onRate(rating === 'disliked' ? null : false)}
                  className={`p-1 rounded-lg transition-colors ${rating === 'disliked' ? 'bg-rose-500 text-white' : 'hover:bg-rose-50 hover:dark:bg-rose-400/10 text-rose-500 dark:text-rose-400'}`}
                >
                  <ThumbsDown size={13} />
                </button>
              </span>
            )}
            {status !== 'dismissed' && status !== 'visited' && onDismiss && <DismissMenu look="pill" onDismiss={onDismiss} />}
            {status === 'dismissed' && (
              <>
                <button
                  onClick={() => onChangeStatus?.('interested')}
                  className="flex items-center gap-1 text-xs font-medium px-2 py-1 rounded-lg bg-rose-50 dark:bg-rose-400/10 text-rose-600 dark:text-rose-400 hover:bg-rose-100 hover:dark:bg-rose-400/20 transition-colors"
                >
                  <RotateCcw size={12} /> {t('event.restore')}
                </button>
                <button
                  onClick={onDelete}
                  title={t('event.deleteForever')}
                  className="p-1.5 rounded-lg text-slate-400 dark:text-slate-500 hover:text-red-500 hover:dark:text-red-400 hover:bg-red-50 hover:dark:bg-red-400/10 transition-colors"
                >
                  <Trash2 size={13} />
                </button>
              </>
            )}
          </div>
        )}

        <div className="mt-auto pt-2 flex items-center gap-2">
          <a
            href={event.url}
            target="_blank"
            rel="noopener noreferrer"
            className="flex-1 flex items-center justify-center gap-1 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg py-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-50 hover:dark:bg-slate-800/50 transition-colors"
          >
            <ExternalLink size={12} /> {eventLinkLabel(event)}
          </a>
          <a
            href={buildGoogleCalendarUrl(event)}
            target="_blank"
            rel="noopener noreferrer"
            title={t('event.addToGcal')}
            className="flex items-center justify-center gap-1 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg py-1.5 px-2.5 text-slate-600 dark:text-slate-300 hover:bg-slate-50 hover:dark:bg-slate-800/50 transition-colors"
          >
            <CalendarPlus size={12} />
          </a>
        </div>
      </div>
    </div>
  );
}
