// Pages load on demand, so opening an app downloads only the page being opened.
// SHARED FILE: identical in finance-tracker, investment-tracker, fitness-tracker,
// goals-tracker and saude (src/shell/). Edit one and copy it to the others.
import { lazy, type ComponentType, type LazyExoticComponent } from 'react';
import { LoadFailed } from './LoadFailed';

const RELOAD_KEY = 'orbit:page-reload';
const RELOAD_GAP_MS = 60_000;

/**
 * A page that won't load usually means a deploy replaced its file while this tab was open:
 * reloading picks up the new version. Once a minute at most, and never while offline (that
 * would swap a working app for the browser's error page).
 */
export function shouldReload(lastReload: number, now: number, online: boolean): boolean {
  return online && now - lastReload > RELOAD_GAP_MS;
}

function reloadForNewVersion(): boolean {
  try {
    if (!shouldReload(Number(sessionStorage.getItem(RELOAD_KEY)) || 0, Date.now(), navigator.onLine)) return false;
    sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
  } catch {
    return false; // no storage to remember the attempt: a reload could loop
  }
  window.location.reload();
  return true;
}

const loaders: (() => Promise<unknown>)[] = [];
const loaderOf = new WeakMap<object, () => Promise<unknown>>();

/** `const Budget = lazyPage(() => import('./pages/Budget'), 'Budget')` */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- any props: the page's own type is kept
export function lazyPage<K extends string, C extends ComponentType<any>>(
  load: () => Promise<{ [P in K]: C }>,
  name: K
): LazyExoticComponent<C> {
  const page = lazy(async () => {
    try {
      return { default: (await load())[name] };
    } catch {
      if (reloadForNewVersion()) return new Promise<{ default: C }>(() => {}); // the page is going away
      return { default: LoadFailed as unknown as C };
    }
  });
  loaders.push(load);
  loaderOf.set(page, load);
  return page;
}

/** Downloads one page ahead of time, given the component lazyPage() returned. */
export function preloadPage(page: unknown): void {
  if (typeof page === 'object' && page !== null) loaderOf.get(page)?.().catch(() => undefined);
}

function idle(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof requestIdleCallback === 'function') requestIdleCallback(() => resolve(), { timeout: 5000 });
    else setTimeout(resolve, 200); // Safari
  });
}

/** Downloads the other pages one by one while nothing else happens, so moving around is instant. */
export async function warmPages(): Promise<void> {
  const saveData = (navigator as { connection?: { saveData?: boolean } }).connection?.saveData;
  if (saveData) return;
  for (const load of loaders) {
    await idle();
    try {
      await load();
    } catch {
      return; // offline or redeployed: the page itself will deal with it when opened
    }
  }
}
