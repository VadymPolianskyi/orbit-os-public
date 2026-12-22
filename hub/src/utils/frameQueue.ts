import type { AppId } from '../types';

/** The apps kept mounted for their bridges; Event Scout mounts only while it is open. */
export type FrameApp = Exclude<AppId, 'events'>;

/** Background start order: the home page's headline numbers first. */
export const FRAME_ORDER: FrameApp[] = ['finance', 'investment', 'goals', 'fitness', 'saude'];

const AT_ONCE = 2;

/**
 * Which apps should be running now. All five used to start together, and a phone spent its
 * first seconds on apps nobody was looking at. The open app starts at once and alone; the
 * rest follow two at a time, each pair after the one before has loaded.
 */
export function framesToStart(started: ReadonlySet<FrameApp>, loaded: ReadonlySet<FrameApp>, view: string): Set<FrameApp> {
  const next = new Set(started);
  const open = FRAME_ORDER.find((app) => app === view);
  if (open) {
    next.add(open);
    if (!loaded.has(open)) return next;
  }
  let loading = [...next].filter((app) => !loaded.has(app)).length;
  for (const app of FRAME_ORDER) {
    if (loading >= AT_ONCE) break;
    if (next.has(app)) continue;
    next.add(app);
    loading += 1;
  }
  return next;
}
