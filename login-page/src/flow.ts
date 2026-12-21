// What the Orbit login page does on each path. Pure, so it is tested without a browser.
//
// The page replaces tinyauth's own screens on auth.<domain> (deploy/Caddyfile). tinyauth still
// does the real work through its API; this decides where a person goes. The rule tinyauth's
// own pages broke: a signed-in person never stays on the login site. With no (usable)
// redirect_uri they go to the hub, never to a "you are logged in as …" card.

export type Screen =
  | { kind: 'go'; url: string } // already signed in: straight on to the target
  | { kind: 'logout'; target: string } // sign out now (Sair), then show the login form
  | { kind: 'login'; target: string; loggedOut?: boolean }
  | { kind: 'unauthorized'; account: string; target: string }
  | { kind: 'error'; target: string };

export interface Where {
  path: string;
  search: string;
  /** Hostname of the login site itself, e.g. auth.orbitos.live. */
  host: string;
  /** Protocol of the login site, 'https:' in production. */
  protocol: string;
}

/** The hub: the bare cookie domain (orbitos.live), on the login site's own protocol. */
export function homeUrl(cookieDomain: string, protocol: string): string {
  return `${protocol}//${cookieDomain}/`;
}

/**
 * The redirect_uri if it points at one of the suite's own sites, else null. Never the login
 * site itself (that would loop), never another domain, never a downgrade to http.
 */
export function safeTarget(raw: string | null, cookieDomain: string, where: Pick<Where, 'host' | 'protocol'>): string | null {
  if (!raw || !cookieDomain) return null;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  if (where.protocol === 'https:' && url.protocol !== 'https:') return null;
  if (url.username || url.password) return null;
  const host = url.hostname.toLowerCase().replace(/\.$/, '');
  const domain = cookieDomain.toLowerCase();
  if (host === where.host.toLowerCase()) return null;
  if (host !== domain && !host.endsWith(`.${domain}`)) return null;
  return url.href;
}

export function decide(where: Where, signedIn: boolean, cookieDomain: string): Screen {
  const params = new URLSearchParams(where.search);
  const target = safeTarget(params.get('redirect_uri'), cookieDomain, where) ?? homeUrl(cookieDomain, where.protocol);
  const path = where.path.replace(/\/+$/, '') || '/';

  if (path === '/logout') return signedIn ? { kind: 'logout', target } : { kind: 'login', target, loggedOut: true };
  if (path === '/error') return { kind: 'error', target };
  if (path === '/unauthorized' && !signedIn) {
    const account = params.get('username') ?? '';
    return account ? { kind: 'unauthorized', account, target } : { kind: 'login', target };
  }
  // /, /login, /continue (where tinyauth lands an OAuth sign-in) and anything else.
  return signedIn ? { kind: 'go', url: target } : { kind: 'login', target };
}

/** The login URL that keeps the target, for after a sign-out or a failed attempt. */
export function loginPath(target: string, home: string): string {
  return target === home ? '/login' : `/login?${new URLSearchParams({ redirect_uri: target })}`;
}
