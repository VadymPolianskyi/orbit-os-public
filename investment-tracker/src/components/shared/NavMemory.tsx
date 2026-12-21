import { useEffect, useLayoutEffect, useRef } from 'react';
import { useLocation, useNavigationType } from 'react-router-dom';
import { isListView, rememberLastView, saveScroll, savedScroll } from '../../utils/navMemory';

/** How long Back keeps trying to reach the saved position while the page fills in. */
const RESTORE_WINDOW_MS = 4000;

/**
 * Remembers the last list view (for the asset page's Back) and each history
 * entry's scroll position, restoring it on Back/Forward. BrowserRouter has no
 * scroll restoration of its own, and the browser's can't help: the page is
 * re-rendered after popstate, and is short at first while prices and charts load.
 */
export function NavMemory() {
  const location = useLocation();
  const navType = useNavigationType();
  const keyRef = useRef(location.key);
  // Tracked continuously: by the time a navigation commits, the new (often
  // shorter) page is already in the DOM and window.scrollY has been clamped.
  const lastYRef = useRef(0);

  useEffect(() => {
    const onScroll = () => {
      lastYRef.current = window.scrollY;
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useLayoutEffect(() => {
    const prevKey = keyRef.current;
    if (prevKey !== location.key) saveScroll(prevKey, lastYRef.current);
    keyRef.current = location.key;
    if (isListView(location.pathname)) rememberLastView(location.pathname + location.search);
  }, [location.key, location.pathname, location.search]);

  useEffect(() => {
    // A new page starts at the top; a REPLACE (wallet tab, caixinha pick)
    // is the same page and must not jump.
    if (navType === 'PUSH') {
      window.scrollTo(0, 0);
      lastYRef.current = 0;
      return;
    }
    if (navType !== 'POP') return;
    const target = savedScroll(location.key);
    if (target === null) return;

    // Keep nudging toward the target while charts and tables grow the page;
    // give up as soon as the user scrolls themselves.
    const started = performance.now();
    let frame = 0;
    let cancelled = false;
    const stop = () => {
      cancelled = true;
      cancelAnimationFrame(frame);
    };
    const attempt = () => {
      if (cancelled) return;
      window.scrollTo(0, target);
      if (Math.abs(window.scrollY - target) > 2 && performance.now() - started < RESTORE_WINDOW_MS) {
        frame = requestAnimationFrame(attempt);
      } else {
        stop();
      }
    };
    frame = requestAnimationFrame(attempt);
    window.addEventListener('wheel', stop, { passive: true });
    window.addEventListener('touchstart', stop, { passive: true });
    window.addEventListener('keydown', stop);
    return () => {
      stop();
      window.removeEventListener('wheel', stop);
      window.removeEventListener('touchstart', stop);
      window.removeEventListener('keydown', stop);
    };
  }, [location.key, navType]);

  return null;
}
