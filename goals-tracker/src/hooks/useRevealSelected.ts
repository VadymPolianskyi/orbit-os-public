import { useEffect } from 'react';

const ROOM = 16; // px kept between the node's label and the panel

/** Scrolls the page just enough that the panel, which opens at the bottom, isn't covering the node it's about. */
export function useRevealSelected(id: string | null) {
  useEffect(() => {
    if (id === null) return;
    // Wait for the panel to have its height; it slides in, but that doesn't change the layout.
    const timer = setTimeout(() => {
      const node = document.querySelector(`[data-map-node="${CSS.escape(id)}"]`);
      const panel = document.querySelector('[data-map-panel]');
      if (!node || !panel) return;
      const foot = (node.querySelector('[data-map-label]') ?? node).getBoundingClientRect().bottom;
      const hidden = foot + ROOM - panel.getBoundingClientRect().top;
      if (hidden > 0) window.scrollBy({ top: hidden, behavior: 'smooth' });
    }, 60);
    return () => clearTimeout(timer);
  }, [id]);
}
