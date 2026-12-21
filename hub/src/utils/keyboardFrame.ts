import type { CSSProperties } from 'react';

/**
 * An embedded app is a fixed iframe from under the header to the bottom of the screen. On an
 * iPad or iPhone the on-screen keyboard does not shrink that: it covers the bottom half of the
 * iframe, and whatever field you tap sits behind it. While the keyboard is up, the visible
 * frame is moved and resized to exactly the visual viewport (the part of the screen above the
 * keyboard), so the app's own window shrinks and its modals and pages lay out in what you can
 * see. The app then scrolls the focused field into view (utils/keepFocusVisible.ts in each app).
 *
 * Chrome on Android already shrinks the layout itself (`interactive-widget=resizes-content` in
 * index.html), so there the gap below is ~0 and this returns null.
 */

/** Smaller gaps are browser chrome (the URL bar collapsing), not a keyboard. */
export const KEYBOARD_MIN_HEIGHT = 120;

export interface ViewportBox {
  height: number;
  offsetTop: number;
  scale: number;
}

export function keyboardFrameStyle(vv: ViewportBox | null, innerHeight: number): CSSProperties | null {
  if (!vv) return null;
  if (Math.abs(vv.scale - 1) > 0.05) return null; // pinch-zoomed, not a keyboard
  if (innerHeight - vv.height < KEYBOARD_MIN_HEIGHT) return null;
  return { position: 'fixed', top: vv.offsetTop, left: 0, right: 0, height: vv.height, zIndex: 20 };
}
