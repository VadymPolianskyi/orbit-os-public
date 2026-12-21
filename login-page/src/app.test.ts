// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { start, type Nav } from './app';
import type { AuthApi, LoginResult } from './api';
import { setLang } from './i18n';

const HUB = 'https://orbitos.live/';

function fakeApi(signedIn: boolean, over: Partial<AuthApi> = {}): AuthApi {
  return {
    app: async () => ({
      title: 'Orbit OS',
      cookieDomain: 'orbitos.live',
      providers: [
        { id: 'google', name: 'Google', oauth: true },
        { id: 'local', name: 'Local', oauth: false },
      ],
    }),
    user: async () => ({ authenticated: signedIn, name: '', username: '', email: '' }),
    login: vi.fn(async (): Promise<LoginResult> => 'ok'),
    logout: vi.fn(async () => true),
    oauthUrl: vi.fn(async () => 'https://accounts.google.com/o/oauth2/auth?x=1'),
    ...over,
  };
}

function nav(path: string, search = ''): Nav & { replace: ReturnType<typeof vi.fn>; rewrite: ReturnType<typeof vi.fn> } {
  return {
    where: { path, search, host: 'auth.orbitos.live', protocol: 'https:' },
    replace: vi.fn(),
    rewrite: vi.fn(),
  };
}

const flush = () => new Promise((r) => setTimeout(r, 0));
let root: HTMLElement;
beforeEach(() => {
  // These cases were written against the Portuguese page.
  setLang('pt');
  document.body.innerHTML = '<div id="root"></div>';
  root = document.getElementById('root')!;
});

describe('login page', () => {
  it('signed in on the bare login site: sent to the hub, not shown "logged in as"', async () => {
    const n = nav('/');
    await start(root, fakeApi(true), n);
    expect(n.replace).toHaveBeenCalledWith(HUB);
    expect(root.textContent).not.toMatch(/logged in|conectado como/i);
  });

  it('Sair: signs out without asking, then shows the form with the way back kept', async () => {
    const api = fakeApi(true);
    const n = nav('/logout', '?redirect_uri=' + encodeURIComponent('https://finance.orbitos.live/'));
    await start(root, api, n);
    expect(api.logout).toHaveBeenCalledTimes(1);
    expect(n.rewrite).toHaveBeenCalledWith('/login?redirect_uri=https%3A%2F%2Ffinance.orbitos.live%2F');
    expect(root.textContent).toContain('Você saiu da sua conta.');
    expect(root.querySelector('form')).not.toBeNull();
  });

  it('password sign-in after Sair goes on to the hub', async () => {
    const api = fakeApi(false);
    const n = nav('/login');
    await start(root, api, n);
    (root.querySelector('input[name=username]') as HTMLInputElement).value = 'vadym';
    (root.querySelector('input[name=password]') as HTMLInputElement).value = 'pw';
    root.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    await flush();
    expect(api.login).toHaveBeenCalledWith('vadym', 'pw');
    expect(n.replace).toHaveBeenCalledWith(HUB);
  });

  it('Google sign-in asks tinyauth for the URL with the target as redirect_uri', async () => {
    const api = fakeApi(false);
    const n = nav('/login', '?redirect_uri=' + encodeURIComponent('https://goals.orbitos.live/'));
    await start(root, api, n);
    (root.querySelector('[data-provider=google]') as HTMLButtonElement).click();
    await flush();
    expect(api.oauthUrl).toHaveBeenCalledWith('google', 'https://goals.orbitos.live/');
    expect(n.replace).toHaveBeenCalledWith('https://accounts.google.com/o/oauth2/auth?x=1');
  });

  it('wrong password: says so and stays', async () => {
    const api = fakeApi(false, { login: vi.fn(async (): Promise<LoginResult> => 'wrong') });
    const n = nav('/login');
    await start(root, api, n);
    (root.querySelector('input[name=username]') as HTMLInputElement).value = 'vadym';
    (root.querySelector('input[name=password]') as HTMLInputElement).value = 'nope';
    root.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    await flush();
    expect(n.replace).not.toHaveBeenCalled();
    expect(root.querySelector('[data-error]')!.textContent).toBe('Usuário ou senha incorretos.');
  });

  it('a Google account not on the list: named, with the form to try another', async () => {
    const n = nav('/unauthorized', '?username=%3Cb%3Ex%40gmail.com');
    await start(root, fakeApi(false), n);
    expect(root.textContent).toContain('<b>x@gmail.com');
    expect(root.querySelector('b')).toBeNull(); // escaped
    expect(root.querySelector('[data-provider=google]')).not.toBeNull();
  });

  it('speaks English too, and the EN | PT switch changes the page and is remembered', async () => {
    setLang('en');
    await start(root, fakeApi(false), nav('/login'));
    expect(root.querySelector('h1')!.textContent).toBe('Sign in');
    expect(root.textContent).toContain('Sign in with Google');
    expect(document.documentElement.lang).toBe('en');
    root.querySelector<HTMLButtonElement>('[data-lang="pt"]')!.click();
    await flush();
    await flush();
    expect(root.querySelector('h1')!.textContent).toBe('Entrar');
    expect(root.textContent).toContain('Entrar com Google');
    expect(localStorage.getItem('orbit-lang')).toBe('pt');
    expect(document.title).toBe('Entrar · Orbit');
  });
});
