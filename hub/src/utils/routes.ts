import type { AppId } from '../types';
import { ROUTE_MESSAGE_TYPE } from './theme';
import { isTrustedOrigin } from './origin';

// Each embedded app identifies itself with one of these when it posts a
// route-change message up to the hub — lets the hub know which app's iframe
// to remember the path for. (message.origin is still checked against
// isTrustedOrigin, but only as a localhost gate — every app shares it.)
export const APP_SOURCES: Record<AppId, string> = {
  goals: 'orbit-goals',
  finance: 'orbit-finance',
  investment: 'orbit-investment',
  events: 'orbit-events',
  fitness: 'orbit-fitness',
  saude: 'orbit-saude',
};

const LAST_PATH_PREFIX = 'orbit:lastpath:';

export function getLastPath(app: AppId): string {
  return localStorage.getItem(LAST_PATH_PREFIX + app) || '';
}

export function setLastPath(app: AppId, path: string): void {
  localStorage.setItem(LAST_PATH_PREFIX + app, path);
}

const SOURCE_TO_APP: Record<string, AppId> = Object.fromEntries(
  Object.entries(APP_SOURCES).map(([app, source]) => [source, app as AppId])
) as Record<string, AppId>;

// Listens for every embedded app's route-change broadcasts and remembers
// each one's last path — so reconstructing an iframe's src after a hub
// refresh reopens it where the user left off, not at its root.
// `onRoute` also hears every report (the home page's quick actions use it to retry an open).
export function listenForRouteChanges(onRoute?: (app: AppId, path: string) => void): () => void {
  function onMessage(e: MessageEvent) {
    if (!isTrustedOrigin(e.origin)) return;
    if (!e.data || e.data.type !== ROUTE_MESSAGE_TYPE || typeof e.data.path !== 'string') return;
    const app = SOURCE_TO_APP[e.data.source as string];
    if (!app) return;
    setLastPath(app, e.data.path || '');
    onRoute?.(app, e.data.path || '');
  }
  window.addEventListener('message', onMessage);
  return () => window.removeEventListener('message', onMessage);
}
