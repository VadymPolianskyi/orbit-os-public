import { useEffect, useRef, useState } from 'react';

/** Tracks an element's content width with a ResizeObserver (falls back to `initial`). */
export function useElementWidth<T extends HTMLElement>(initial = 800) {
  const ref = useRef<T | null>(null);
  const [width, setWidth] = useState(initial);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (el.clientWidth > 0) setWidth(el.clientWidth);
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((items) => {
      const w = Math.round(items[0]?.contentRect.width ?? 0);
      if (w > 0) setWidth(w);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}
