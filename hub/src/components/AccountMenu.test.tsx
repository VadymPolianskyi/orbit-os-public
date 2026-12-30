// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let container: HTMLDivElement;
async function render(node: React.ReactNode) {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => root.render(node));
  await act(async () => {}); // let the fetch settle
}
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllEnvs();
  vi.resetModules();
});

const answer = (body: unknown, ok = true) => vi.fn(async () => ({ ok, json: async () => body }) as Response);

const bar = { theme: 'light' as const, onToggleTheme: () => {}, onRefresh: () => {}, onOpenSettings: () => {} };

describe('AccountMenu', () => {
  it('shows who is signed in and a Sair link to the login gate', async () => {
    vi.stubEnv('VITE_AUTH_URL', 'https://auth.orbitos.live');
    const { AccountMenu } = await import('./AccountMenu');
    const fetchImpl = answer({ id: 'joyce', name: 'Joyce Example', people: [] });
    await render(<AccountMenu {...bar} fetchImpl={fetchImpl} />);
    expect(fetchImpl).toHaveBeenCalledWith('/__sync/me', expect.anything());
    expect(container.textContent).toContain('JE');
    expect(container.textContent).toContain('Joyce');
    const sair = container.querySelector('a')!;
    // With the way back: without it, signing in again stranded the person on the login site.
    expect(sair.getAttribute('href')).toBe(
      `https://auth.orbitos.live/logout?redirect_uri=${encodeURIComponent(`${window.location.origin}/`)}`,
    );
  });

  it('local dev without a login gate: the person, no Sair link', async () => {
    const { AccountMenu } = await import('./AccountMenu');
    await render(<AccountMenu {...bar} fetchImpl={answer({ id: 'vadym', name: 'Vadym Polianskyi' })} />);
    expect(container.textContent).toContain('VP');
    expect(container.querySelector('a')).toBeNull();
  });

  it('no sync server, an error answer or a malformed one: shows only the language switch', async () => {
    const { AccountMenu } = await import('./AccountMenu');
    await render(<AccountMenu {...bar} fetchImpl={vi.fn(async () => { throw new TypeError('Failed to fetch'); })} />);
    expect(container.querySelector('[data-testid="account-menu"]')).toBeNull();
    expect(container.querySelectorAll('button[aria-pressed]').length).toBe(2);
    await act(async () => root.unmount());
    await render(<AccountMenu {...bar} fetchImpl={answer({ error: 'unknown person' }, false)} />);
    expect(container.querySelector('[data-testid="account-menu"]')).toBeNull();
    expect(container.querySelectorAll('button[aria-pressed]').length).toBe(2);
    await act(async () => root.unmount());
    await render(<AccountMenu {...bar} fetchImpl={answer({ id: 7 })} />);
    expect(container.querySelector('[data-testid="account-menu"]')).toBeNull();
    expect(container.querySelectorAll('button[aria-pressed]').length).toBe(2);
  });

  it('phones and tablets: theme, language, refresh and Sair are behind the avatar; a tap outside closes it', async () => {
    vi.stubEnv('VITE_AUTH_URL', 'https://auth.orbitos.live');
    const { AccountMenu } = await import('./AccountMenu');
    const onRefresh = vi.fn();
    const onToggleTheme = vi.fn();
    await render(<AccountMenu {...bar} onRefresh={onRefresh} onToggleTheme={onToggleTheme} fetchImpl={answer({ id: 'joyce', name: 'Joyce Example' })} />);
    const avatar = container.querySelector<HTMLButtonElement>('button[aria-haspopup]')!;
    const menu = () => document.querySelector<HTMLElement>('body > div [role=dialog]');
    expect(menu()).toBeNull();
    await act(async () => avatar.click());
    expect(menu()!.querySelectorAll('button[aria-pressed]').length).toBe(2);
    expect(menu()!.querySelector('a')!.getAttribute('href')).toContain('/logout');
    const [theme, refresh] = [...menu()!.querySelectorAll<HTMLButtonElement>('button:not([aria-pressed])')];
    await act(async () => theme.click());
    expect(onToggleTheme).toHaveBeenCalledOnce();
    expect(menu()).not.toBeNull();
    await act(async () => refresh.click());
    expect(onRefresh).toHaveBeenCalledOnce();
    expect(menu()).toBeNull();
    await act(async () => avatar.click());
    await act(async () => menu()!.parentElement!.click());
    expect(menu()).toBeNull();
  });
});

it('settings: opened from the bar, with a dot when the backup needs its owner', async () => {
  const { AccountMenu } = await import('./AccountMenu');
  const onOpenSettings = vi.fn();
  await render(<AccountMenu {...bar} onOpenSettings={onOpenSettings} alert fetchImpl={answer({ id: 'vadym', name: 'Vadym Example' })} />);
  const gear = container.querySelector<HTMLButtonElement>('button[aria-label^="Settings"]')!;
  expect(gear.getAttribute('aria-label')).toContain('backup needs you');
  await act(async () => gear.click());
  expect(onOpenSettings).toHaveBeenCalledOnce();
});
