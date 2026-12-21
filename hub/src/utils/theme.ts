// Shared theme protocol used by Orbit (this hub) and every embedded app —
// each app is a separate origin (different port), so localStorage can't be
// shared directly. Instead: the hub is the source of truth when apps are
// embedded, broadcasting theme changes to every iframe via postMessage; each
// app also persists its own copy locally so it still remembers the last
// theme when opened standalone (outside the hub) in its own tab.
export type Theme = 'light' | 'dark';

export const THEME_STORAGE_KEY = 'orbit-theme';
export const ORBIT_MESSAGE_SOURCE = 'orbit-hub';
export const THEME_MESSAGE_TYPE = 'orbit:theme';
export const ROUTE_MESSAGE_TYPE = 'orbit:route';

export interface ThemeMessage {
  source: string;
  type: typeof THEME_MESSAGE_TYPE;
  theme: Theme;
}

export interface RouteMessage {
  source: string;
  type: typeof ROUTE_MESSAGE_TYPE;
  path: string;
}

export function isTheme(value: unknown): value is Theme {
  return value === 'light' || value === 'dark';
}

export function getStoredTheme(): Theme | null {
  const raw = localStorage.getItem(THEME_STORAGE_KEY);
  return isTheme(raw) ? raw : null;
}

export function getInitialTheme(): Theme {
  return getStoredTheme() ?? (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
}

export function applyTheme(theme: Theme): void {
  document.documentElement.classList.toggle('dark', theme === 'dark');
  localStorage.setItem(THEME_STORAGE_KEY, theme);
}
