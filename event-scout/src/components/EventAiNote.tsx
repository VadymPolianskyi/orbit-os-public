import { useEffect, useState } from 'react';
import { Sparkles, ThumbsUp, ThumbsDown } from 'lucide-react';
import { api, AiNoteError } from '../api/client';
import type { AiNote } from '../types';
import { t } from '../i18n';

interface Props {
  eventId: string;
}

// Fetched when the card actually mounts (not upfront for every event a research
// run finds) — a collapsed category group or an inactive tab never mounts its
// cards at all, so this still only ever pays for events actually being shown,
// just without depending on IntersectionObserver's compositor-tied timing.
export function EventAiNote({ eventId }: Props) {
  const [note, setNote] = useState<AiNote | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Starts in the loading state; EventCard keys this component by event id,
  // so a different event always gets a fresh instance rather than a reset.
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    api
      .getAiNote(eventId)
      .then((result) => {
        if (!cancelled) setNote(result);
      })
      .catch((err) => {
        if (cancelled) return;
        // AI_NOT_CONFIGURED means the optional Anthropic-powered note feature
        // just isn't set up — not an error worth surfacing on every single
        // card. Stay silent instead of nagging about a feature the user may
        // not want at all.
        if (err instanceof AiNoteError && err.code === 'AI_NOT_CONFIGURED') return;
        setError(t('aiNote.failed'));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [eventId]);

  return (
    <div className="mt-2 pt-2 border-t border-slate-100 dark:border-slate-800 min-h-[1.25rem]">
      {loading && (
        <p className="flex items-center gap-1.5 text-xs text-slate-400 dark:text-slate-500">
          <Sparkles size={12} className="flex-shrink-0 animate-pulse text-indigo-300 dark:text-indigo-500" />
          {t('aiNote.loading')}
        </p>
      )}
      {error && (
        <p className="flex items-start gap-1.5 text-xs text-slate-300 dark:text-slate-600">
          <Sparkles size={12} className="flex-shrink-0 mt-0.5" />
          {error}
        </p>
      )}
      {note && (
        <p className="flex items-start gap-1.5 text-xs text-slate-500 dark:text-slate-400">
          {note.interesting === true && <ThumbsUp size={12} className="flex-shrink-0 mt-0.5 text-green-500" />}
          {note.interesting === false && <ThumbsDown size={12} className="flex-shrink-0 mt-0.5 text-rose-400" />}
          {note.interesting === null && <Sparkles size={12} className="flex-shrink-0 mt-0.5 text-indigo-400" />}
          <span>{note.text}</span>
        </p>
      )}
    </div>
  );
}
