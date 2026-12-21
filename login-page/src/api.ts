// The slice of tinyauth's API (v5) the page uses. Same origin: Caddy sends /api/* to tinyauth.

export interface Provider {
  id: string;
  name: string;
  oauth: boolean;
}

export interface AppContext {
  title: string;
  cookieDomain: string;
  providers: Provider[];
}

export interface UserContext {
  authenticated: boolean;
  name: string;
  username: string;
  email: string;
}

export type LoginResult = 'ok' | 'totp' | 'wrong' | 'locked' | 'failed';

export interface AuthApi {
  app(): Promise<AppContext>;
  user(): Promise<UserContext>;
  login(username: string, password: string): Promise<LoginResult>;
  logout(): Promise<boolean>;
  /** The provider's sign-in URL, or null when tinyauth can't make one. */
  oauthUrl(provider: string, redirectUri: string): Promise<string | null>;
}

const json = { 'Content-Type': 'application/json', Accept: 'application/json' };

export function tinyauthApi(fetchImpl: typeof fetch = fetch): AuthApi {
  const get = async (path: string) => {
    const res = await fetchImpl(path, { credentials: 'same-origin', headers: { Accept: 'application/json' } });
    if (!res.ok) throw new Error(`${path}: ${res.status}`);
    return res.json();
  };
  return {
    async app() {
      const body = await get('/api/context/app');
      return {
        title: String(body?.ui?.title || 'Orbit'),
        cookieDomain: String(body?.app?.cookieDomain || ''),
        providers: Array.isArray(body?.auth?.providers) ? body.auth.providers : [],
      };
    },
    async user() {
      const body = await get('/api/context/user');
      return {
        authenticated: body?.authenticated === true || body?.auth?.authenticated === true,
        name: String(body?.name ?? body?.auth?.name ?? ''),
        username: String(body?.username ?? body?.auth?.username ?? ''),
        email: String(body?.email ?? body?.auth?.email ?? ''),
      };
    },
    async login(username, password) {
      try {
        const res = await fetchImpl('/api/user/login', {
          method: 'POST',
          credentials: 'same-origin',
          headers: json,
          body: JSON.stringify({ username, password }),
        });
        if (res.status === 401) return 'wrong';
        if (res.status === 429) return 'locked';
        if (!res.ok) return 'failed';
        const body = await res.json().catch(() => ({}));
        return body?.totpPending ? 'totp' : 'ok';
      } catch {
        return 'failed';
      }
    },
    async logout() {
      try {
        const res = await fetchImpl('/api/user/logout', { method: 'POST', credentials: 'same-origin', headers: json });
        return res.ok;
      } catch {
        return false;
      }
    },
    async oauthUrl(provider, redirectUri) {
      try {
        const q = new URLSearchParams({ redirect_uri: redirectUri });
        const body = await get(`/api/oauth/url/${encodeURIComponent(provider)}?${q}`);
        return typeof body?.url === 'string' ? body.url : null;
      } catch {
        return null;
      }
    },
  };
}
