import { useEffect, useState, type RefObject } from 'react';
import { api } from '../api/client';
import type { EventItem } from '../types';
import { t, type TKey } from '../i18n';

export type ImageKind = 'event' | 'venue' | 'commons' | 'ai';

// One request per event id for the whole page (card + detail modal share it),
// and at most two generations in flight: a fast scroll through a long list
// shouldn't fire a burst of paid image calls. The server also caps per day.
const requests = new Map<string, Promise<string | null>>();
const waiting: (() => void)[] = [];
let running = 0;
const MAX_PARALLEL = 2;

async function withSlot<T>(task: () => Promise<T>): Promise<T> {
  if (running >= MAX_PARALLEL) await new Promise<void>((resolve) => waiting.push(resolve));
  running++;
  try {
    return await task();
  } finally {
    running--;
    waiting.shift()?.();
  }
}

export function requestIllustration(id: string): Promise<string | null> {
  if (!requests.has(id)) {
    requests.set(
      id,
      withSlot(() => api.getIllustration(id))
        .then((r) => r.url)
        // Not configured / daily cap / model failure: keep the icon, don't retry this session.
        .catch(() => null)
    );
  }
  return requests.get(id)!;
}

/**
 * The picture for an event card: the real photo when it loads, otherwise an
 * AI illustration — requested only once the element is actually on screen.
 */
export function useEventImage(event: EventItem, ref: RefObject<Element | null>, { eager = false } = {}) {
  const [photoFailed, setPhotoFailed] = useState(false);
  const [generated, setGenerated] = useState<string | null>(null);
  const [generating, setGenerating] = useState(false);

  const illustration = event.illustrationUrl ?? generated;
  const hasPhoto = !!event.imageUrl && !photoFailed;
  const needsIllustration = !hasPhoto && !illustration;

  useEffect(() => {
    if (!needsIllustration) return;
    let cancelled = false;
    const start = () => {
      setGenerating(true);
      requestIllustration(event.id).then((url) => {
        if (cancelled) return;
        setGenerating(false);
        if (url) setGenerated(url);
      });
    };
    if (eager) {
      start();
      return () => {
        cancelled = true;
      };
    }
    // No IntersectionObserver (tests, very old browsers): never generate
    // implicitly — the category icon stays.
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        io.disconnect();
        start();
      }
    }, { rootMargin: '200px' });
    io.observe(el);
    return () => {
      cancelled = true;
      io.disconnect();
    };
  }, [needsIllustration, event.id, eager, ref]);

  const src = hasPhoto ? event.imageUrl! : illustration ?? undefined;
  const kind: ImageKind | null = hasPhoto ? (event.imageSource ?? 'event') : illustration ? 'ai' : null;
  return { src, kind, generating, onError: () => (hasPhoto ? setPhotoFailed(true) : setGenerated(null)) };
}

const IMAGE_KIND_LABEL_KEY: Record<ImageKind, TKey | null> = {
  event: null,
  venue: 'image.venue',
  commons: 'image.venue',
  ai: 'image.ai',
};

/** The small caption on a picture ("Venue photo", "AI illustration"); none for the event's own photo. */
export function imageKindLabel(kind: ImageKind | null): string | null {
  const key = kind ? IMAGE_KIND_LABEL_KEY[kind] : null;
  return key ? t(key) : null;
}
