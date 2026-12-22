// SHARED FILE: identical in every app that has src/shell/.
import { isValidElement, useEffect, useRef, type ReactNode } from 'react';
import { Routes, createRoutesFromElements, matchRoutes, useLocation } from 'react-router-dom';
import { useParked } from './parked';
import { preloadPage, warmPages } from './lazyPage';

/** After the first screen is up (or, parked, after the hub is), so it never competes with it. */
const WARM_DELAY_MS = 4000;

/**
 * <Routes>, except that an app parked in the hub (see parked.ts) renders `parked` instead of
 * its pages. A parked app downloads the page it will open on once things are quiet; a shown
 * one downloads the rest of its pages.
 */
export function AppRoutes({ children, parked: whileParked = null }: { children: ReactNode; parked?: ReactNode }) {
  const parked = useParked();
  const { pathname } = useLocation();
  const latest = useRef({ children, pathname });
  useEffect(() => {
    latest.current = { children, pathname };
  });

  useEffect(() => {
    const timer = setTimeout(() => {
      if (!parked) {
        void warmPages();
        return;
      }
      const matches = matchRoutes(createRoutesFromElements(latest.current.children), latest.current.pathname) ?? [];
      for (const { route } of matches) if (isValidElement(route.element)) preloadPage(route.element.type);
    }, WARM_DELAY_MS);
    return () => clearTimeout(timer);
  }, [parked]);

  return parked ? whileParked : <Routes>{children}</Routes>;
}
