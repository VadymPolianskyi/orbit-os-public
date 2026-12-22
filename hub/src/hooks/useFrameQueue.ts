import { useCallback, useEffect, useState } from 'react';
import { FRAME_ORDER, framesToStart, type FrameApp } from '../utils/frameQueue';

/** An app that hasn't loaded by then no longer holds up the others. */
const LOAD_TIMEOUT_MS = 4000;

interface Frames {
  started: ReadonlySet<FrameApp>;
  loaded: ReadonlySet<FrameApp>;
  /** Shown at least once. */
  opened: ReadonlySet<FrameApp>;
}

/** Starts the embedded apps in turn (utils/frameQueue.ts) and remembers which were opened. */
export function useFrameQueue(view: string): Frames & { onLoaded: (app: FrameApp) => void } {
  const [frames, setFrames] = useState<Frames>({ started: new Set(), loaded: new Set(), opened: new Set() });

  const open = FRAME_ORDER.find((app) => app === view);
  const started = framesToStart(frames.started, frames.loaded, view);
  const newlyOpened = open !== undefined && !frames.opened.has(open);
  if (started.size !== frames.started.size || newlyOpened) {
    // Adjusting state while rendering, so the opened app is in this very render.
    setFrames({ ...frames, started, opened: newlyOpened ? new Set([...frames.opened, open]) : frames.opened });
  }

  const onLoaded = useCallback((app: FrameApp) => {
    setFrames((f) => (f.loaded.has(app) ? f : { ...f, loaded: new Set([...f.loaded, app]) }));
  }, []);

  useEffect(() => {
    const waiting = [...frames.started].filter((app) => !frames.loaded.has(app));
    if (waiting.length === 0) return;
    const timer = setTimeout(() => waiting.forEach(onLoaded), LOAD_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [frames.started, frames.loaded, onLoaded]);

  return { ...frames, onLoaded };
}
