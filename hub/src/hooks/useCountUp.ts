import { useEffect, useRef, useState } from 'react';

const DURATION_MS = 750;

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

/**
 * Animates a number from its previous value (or 0 on first mount) to `target`
 * over ~750ms using requestAnimationFrame + an ease-out curve. No animation
 * library involved — matches the rest of the suite's CSS/rAF-only approach
 * (see goals-tracker's confetti-on-task-complete for the same philosophy).
 *
 * Skips the animation entirely (jumps straight to `target`) when the user has
 * `prefers-reduced-motion: reduce` set.
 */
export function useCountUp(target: number, duration: number = DURATION_MS): number {
  const [display, setDisplay] = useState(0);
  const prevTargetRef = useRef(0);

  useEffect(() => {
    const from = prevTargetRef.current;
    const to = target;

    if (from === to) {
      return;
    }

    // Reduced motion = a zero-length animation: the first frame jumps
    // straight to `target` (setState stays inside the rAF callback, never
    // synchronously in the effect body).
    const ms = prefersReducedMotion() ? 0 : duration;

    let rafId: number;
    const start = performance.now();

    const tick = (now: number) => {
      const elapsed = now - start;
      const t = ms <= 0 ? 1 : Math.min(elapsed / ms, 1);
      setDisplay(from + (to - from) * easeOutCubic(t));
      if (t < 1) {
        rafId = requestAnimationFrame(tick);
      } else {
        prevTargetRef.current = to;
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [target, duration]);

  return display;
}
