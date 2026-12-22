import { useEffect, useState } from 'react';
import type { Point } from '../utils/flowLayout';

const GLIDE_MS = 420;

interface Glide {
  signature: string;
  jumpKey: string;
  from: Map<string, Point>;
  to: Map<string, Point>;
  progress: number; // 0..1; 1 = arrived
}

const signatureOf = (points: Map<string, Point>) => [...points].map(([id, p]) => `${id}:${Math.round(p.x)},${Math.round(p.y)}`).join('|');
const ease = (p: number) => 1 - (1 - p) ** 3;
const reducedMotion = () => typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function shownAt({ from, to, progress }: Glide): Map<string, Point> {
  if (progress >= 1) return to;
  const k = ease(progress);
  return new Map([...to].map(([id, p]) => {
    const f = from.get(id) ?? p;
    return [id, { x: f.x + (p.x - f.x) * k, y: f.y + (p.y - f.y) * k }];
  }));
}

/**
 * Nodes glide to a new spot instead of jumping there — after a tidy up, a reset, an undo, or when a
 * new connection re-orders the steps. Done in JS rather than with CSS transitions so the lines between
 * the nodes move with them (Safari can't transition an SVG path's `d`).
 *
 * `instantId` is the node under the user's finger, which must follow it exactly. A change of `jumpKey`
 * (another goal opened, the window resized) goes straight to the new spots.
 */
export function useGlide(targets: Map<string, Point>, jumpKey: string, instantId?: string): Map<string, Point> {
  const signature = signatureOf(targets);
  const [glide, setGlide] = useState<Glide>(() => ({ signature, jumpKey, from: targets, to: targets, progress: 1 }));

  let current = glide;
  if (glide.signature !== signature || glide.jumpKey !== jumpKey) {
    const from = new Map(shownAt(glide));
    if (instantId && targets.has(instantId)) from.set(instantId, targets.get(instantId)!);
    const moves = [...targets].some(([id, p]) => {
      const f = from.get(id);
      return f !== undefined && Math.hypot(f.x - p.x, f.y - p.y) > 1;
    });
    const animate = moves && glide.jumpKey === jumpKey && !reducedMotion();
    current = { signature, jumpKey, from, to: targets, progress: animate ? 0 : 1 };
    setGlide(current);
  }

  const moving = current.progress < 1;
  useEffect(() => {
    if (!moving) return;
    const arrive = (progress: number) => setGlide((g) => (g.signature === signature && g.progress < 1 ? { ...g, progress } : g));
    const start = performance.now();
    let frame = requestAnimationFrame(function step(now) {
      const progress = Math.min(1, Math.max(0, (now - start) / GLIDE_MS));
      arrive(progress);
      if (progress < 1) frame = requestAnimationFrame(step);
    });
    // A hidden page gets no frames: make sure everything still ends up where it belongs.
    const fallback = setTimeout(() => arrive(1), GLIDE_MS + 200);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(fallback);
    };
  }, [moving, signature]);

  return shownAt(current);
}
