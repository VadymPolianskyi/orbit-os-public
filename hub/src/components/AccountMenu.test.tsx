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

describe('AccountMenu', () => {
  it('shows who is signed in and a Sair link to the login gate', async () => {
    vi.stubEnv('VITE_AUTH_URL', 'https://auth.orbitos.live');
    const { AccountMenu } = await import('./AccountMenu');
    const fetchImpl = answer({ id: 'joyce', name: 'Joyce Example', people: [] });
    await render(<AccountMenu fetchImpl={fetchImpl} />);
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
    await render(<AccountMenu fetchImpl={answer({ id: 'vadym', name: 'Vadym Polianskyi' })} />);
    expect(container.textContent).toContain('VP');
    expect(container.querySelector('a')).toBeNull();
  });

  it('no sync server, an error answer or a malformed one: shows only the language switch', async () => {
    const { AccountMenu } = await import('./AccountMenu');
    await render(<AccountMenu fetchImpl={vi.fn(async () => { throw new TypeError('Failed to fetch'); })} />);
    expect(container.querySelector('[data-testid="account-menu"]')).toBeNull();
    expect(container.querySelectorAll('button[aria-pressed]').length).toBe(2);
    await act(async () => root.unmount());
    await render(<AccountMenu fetchImpl={answer({ error: 'unknown person' }, false)} />);
    expect(container.querySelector('[data-testid="account-menu"]')).toBeNull();
    expect(container.querySelectorAll('button[aria-pressed]').length).toBe(2);
    await act(async () => root.unmount());
    await render(<AccountMenu fetchImpl={answer({ id: 7 })} />);
    expect(container.querySelector('[data-testid="account-menu"]')).toBeNull();
    expect(container.querySelectorAll('button[aria-pressed]').length).toBe(2);
  });
});
