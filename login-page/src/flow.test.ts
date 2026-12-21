import { describe, it, expect } from 'vitest';
import { decide, safeTarget, loginPath } from './flow';

const site = { host: 'auth.orbitos.live', protocol: 'https:' };
const at = (path: string, search = '') => ({ ...site, path, search });
const HUB = 'https://orbitos.live/';

describe('decide', () => {
  // The bug: after Sair and a new sign-in (password or Google), tinyauth had no redirect_uri
  // and parked the person on "you are logged in as …". A signed-in person always leaves.
  it('signed in with no redirect_uri: goes to the hub, on every landing path', () => {
    for (const path of ['/', '/login', '/continue', '/anything']) {
      expect(decide(at(path), true, 'orbitos.live')).toEqual({ kind: 'go', url: HUB });
    }
  });

  it('signed in with a redirect_uri to one of the apps: goes there', () => {
    const q = '?redirect_uri=' + encodeURIComponent('https://finance.orbitos.live/spending');
    expect(decide(at('/continue', q), true, 'orbitos.live')).toEqual({ kind: 'go', url: 'https://finance.orbitos.live/spending' });
  });

  it('Sair signs out at once, no confirmation card, and keeps the way back', () => {
    const q = '?redirect_uri=' + encodeURIComponent(HUB);
    expect(decide(at('/logout', q), true, 'orbitos.live')).toEqual({ kind: 'logout', target: HUB });
  });

  it('already signed out on /logout: the login form, saying so', () => {
    expect(decide(at('/logout'), false, 'orbitos.live')).toEqual({ kind: 'login', target: HUB, loggedOut: true });
  });

  it('signed out: the login form, remembering where to go after', () => {
    const q = '?redirect_uri=' + encodeURIComponent('https://goals.orbitos.live/habits');
    expect(decide(at('/login', q), false, 'orbitos.live')).toEqual({ kind: 'login', target: 'https://goals.orbitos.live/habits' });
  });

  it('a Google account that is not on the list: says which one', () => {
    expect(decide(at('/unauthorized', '?username=someone%40gmail.com'), false, 'orbitos.live')).toEqual({
      kind: 'unauthorized',
      account: 'someone@gmail.com',
      target: HUB,
    });
    expect(decide(at('/unauthorized'), false, 'orbitos.live').kind).toBe('login');
  });

  it('a failed sign-in: the error screen', () => {
    expect(decide(at('/error'), false, 'orbitos.live').kind).toBe('error');
  });
});

describe('safeTarget', () => {
  const t = (raw: string | null) => safeTarget(raw, 'orbitos.live', site);
  it('accepts the hub and its app subdomains', () => {
    expect(t('https://orbitos.live/')).toBe(HUB);
    expect(t('https://saude.orbitos.live/x?y=1')).toBe('https://saude.orbitos.live/x?y=1');
  });
  it('refuses other sites, look-alikes, the login site itself, http and junk', () => {
    expect(t('https://evil.com/')).toBeNull();
    expect(t('https://orbitos.live.evil.com/')).toBeNull();
    expect(t('https://evilorbitos.live/')).toBeNull();
    expect(t('https://auth.orbitos.live/logout')).toBeNull();
    expect(t('http://orbitos.live/')).toBeNull();
    expect(t('javascript:alert(1)')).toBeNull();
    expect(t('https://user:pw@orbitos.live/')).toBeNull();
    expect(t('/relative')).toBeNull();
    expect(t(null)).toBeNull();
  });
  it('a bad redirect_uri falls back to the hub', () => {
    expect(decide(at('/login', '?redirect_uri=https%3A%2F%2Fevil.com'), true, 'orbitos.live')).toEqual({ kind: 'go', url: HUB });
  });
});

describe('loginPath', () => {
  it('drops the redirect_uri when it is just the hub', () => {
    expect(loginPath(HUB, HUB)).toBe('/login');
    expect(loginPath('https://fitness.orbitos.live/food', HUB)).toBe('/login?redirect_uri=https%3A%2F%2Ffitness.orbitos.live%2Ffood');
  });
});
