// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { applyTheme, getInitialTheme, getStoredTheme, isTheme, THEME_STORAGE_KEY } from './theme';

function mockPrefersDark(dark: boolean) {
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: dark && q.includes('dark'), media: q }));
}

describe('theme utils', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.classList.remove('dark');
    vi.unstubAllGlobals();
  });

  it('isTheme accepts only light/dark', () => {
    expect(isTheme('light')).toBe(true);
    expect(isTheme('dark')).toBe(true);
    for (const v of ['Dark', 'system', '', null, undefined, 1, { theme: 'dark' }]) expect(isTheme(v)).toBe(false);
  });

  it('getStoredTheme ignores garbage in localStorage', () => {
    expect(getStoredTheme()).toBeNull();
    localStorage.setItem(THEME_STORAGE_KEY, 'purple');
    expect(getStoredTheme()).toBeNull();
    localStorage.setItem(THEME_STORAGE_KEY, 'dark');
    expect(getStoredTheme()).toBe('dark');
  });

  it('getInitialTheme prefers the stored theme over the OS preference', () => {
    mockPrefersDark(true);
    localStorage.setItem(THEME_STORAGE_KEY, 'light');
    expect(getInitialTheme()).toBe('light');
  });

  it('getInitialTheme falls back to prefers-color-scheme', () => {
    mockPrefersDark(true);
    expect(getInitialTheme()).toBe('dark');
    mockPrefersDark(false);
    expect(getInitialTheme()).toBe('light');
  });

  it('applyTheme toggles the dark class and persists', () => {
    applyTheme('dark');
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark');
    applyTheme('light');
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('light');
  });
});
