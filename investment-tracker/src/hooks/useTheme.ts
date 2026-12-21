import { useCallback, useSyncExternalStore } from 'react';
import { postToHub, isFromHub } from '../utils/orbitHub';

// Same protocol as the Orbit hub and every other embedded app (see hub's
// src/utils/theme.ts) — each app is a separate origin so localStorage can't
// be shared directly. Orbit is the source of truth while embedded (pushes
// 'orbit:theme' via postMessage); this app also persists its own copy so it
// still remembers the last theme when opened standalone in its own tab, and
// posts back up when toggled locally so Orbit + sibling apps stay in sync.
export type Theme = 'light' | 'dark';

const STORAGE_KEY = 'orbit-theme';
const MESSAGE_TYPE = 'orbit:theme';
const SOURCE = 'orbit-investment';

function getInitialTheme(): Theme {
  const stored = localStorage.getItem(STORAGE_KEY);
  if (stored === 'light' || stored === 'dark') return stored;
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function applyTheme(theme: Theme): void {
  document.documentElement.classList.toggle('dark', theme === 'dark');
  localStorage.setItem(STORAGE_KEY, theme);
}

// One module-level theme shared by every useTheme() caller. Per-hook state
// meant a toggle in the sidebar only re-rendered the sidebar — charts that
// read their colors from their own useTheme() stayed on the old theme.
let current: Theme = getInitialTheme();
applyTheme(current);
const listeners = new Set<() => void>();

function setCurrentTheme(next: Theme): void {
  if (next === current) return;
  current = next;
  applyTheme(next);
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

window.addEventListener('message', (e: MessageEvent) => {
  if (!isFromHub(e)) return;
  if (!e.data || e.data.type !== MESSAGE_TYPE || e.data.source === SOURCE) return;
  if (e.data.theme !== 'light' && e.data.theme !== 'dark') return;
  setCurrentTheme(e.data.theme);
});

export function useTheme() {
  const theme = useSyncExternalStore(subscribe, () => current);

  const toggle = useCallback(() => {
    const next: Theme = current === 'dark' ? 'light' : 'dark';
    setCurrentTheme(next);
    postToHub({ source: SOURCE, type: MESSAGE_TYPE, theme: next });
  }, []);

  return { theme, toggle };
}
