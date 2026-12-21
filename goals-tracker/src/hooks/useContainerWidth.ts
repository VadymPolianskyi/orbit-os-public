import { useCallback, useEffect, useState } from 'react';

// Generic ResizeObserver hook — used both to measure the roadmap container's
// width (for node layout) and a detail panel's height (for push-down reflow).
// Measures the real DOM size rather than keying off viewport breakpoints,
// since this app can be viewed full-page or embedded in the hub's iframe at
// an arbitrary width.
//
// Uses a CALLBACK ref rather than a plain ref object: the roadmap container
// only exists in the DOM once there's at least one goal (the empty state
// renders instead before that), so a plain `useRef` + `useEffect(..., [])`
// would find `ref.current` still null on first mount and never get another
// chance to attach — a callback ref fires again whenever the node actually
// appears, however late.
export function useContainerSize<T extends HTMLElement>() {
  const [node, setNode] = useState<T | null>(null);
  const ref = useCallback((el: T | null) => setNode(el), []);
  const [size, setSize] = useState({ width: 0, height: 0 });

  useEffect(() => {
    if (!node) return;
    const observer = new ResizeObserver(([entry]) => {
      setSize({ width: entry.contentRect.width, height: entry.contentRect.height });
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, [node]);

  return { ref, ...size };
}
