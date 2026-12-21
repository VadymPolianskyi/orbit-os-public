// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

// useTheme keeps module-level state and registers its listener on import, so
// each test loads a fresh copy.
async function load() {
  vi.resetModules();
  return import('./useTheme');
}

function send(data: unknown, origin = 'http://localhost:5176') {
  window.dispatchEvent(new MessageEvent('message', { data, origin }));
}

const isDark = () => document.documentElement.classList.contains('dark');

beforeEach(() => {
  localStorage.clear();
  document.documentElement.classList.remove('dark');
});

describe('useTheme message receiver', () => {
  it('starts from the stored theme', async () => {
    localStorage.setItem('orbit-theme', 'dark');
    await load();
    expect(isDark()).toBe(true);
  });

  it('adopts a theme pushed by the hub, and persists it', async () => {
    await load();
    send({ source: 'orbit-hub', type: 'orbit:theme', theme: 'dark' });
    expect(isDark()).toBe(true);
    expect(localStorage.getItem('orbit-theme')).toBe('dark');
  });

  it('ignores messages from untrusted origins', async () => {
    await load();
    send({ source: 'orbit-hub', type: 'orbit:theme', theme: 'dark' }, 'https://evil.example');
    send({ source: 'orbit-hub', type: 'orbit:theme', theme: 'dark' }, 'http://localhost:9999');
    expect(isDark()).toBe(false);
  });

  it('ignores invalid theme values, other message types and its own echo', async () => {
    await load();
    send({ source: 'orbit-hub', type: 'orbit:theme', theme: 'purple' });
    send({ source: 'orbit-hub', type: 'orbit:route', theme: 'dark' });
    send({ source: 'orbit-events', type: 'orbit:theme', theme: 'dark' });
    send(null);
    expect(isDark()).toBe(false);
    expect(localStorage.getItem('orbit-theme')).toBe('light');
  });
});
