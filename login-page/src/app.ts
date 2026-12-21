import type { AuthApi, AppContext, LoginResult } from './api';
import { decide, homeUrl, loginPath, type Screen, type Where } from './flow';
import { getLang, setLang, t, type Lang } from './i18n';

export interface Nav {
  where: Where;
  /** Leave the login site (location.replace: the login page stays out of history). */
  replace(url: string): void;
  /** Change the address bar without reloading (history.replaceState). */
  rewrite(path: string): void;
}

const GOOGLE_G = `<svg viewBox="0 0 48 48" aria-hidden="true" width="18" height="18"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>`;
const ORBIT_MARK = `<svg viewBox="0 0 32 32" fill="none" aria-hidden="true"><circle cx="16" cy="16" r="3.6" fill="white"/><ellipse cx="16" cy="16" rx="11" ry="5.5" stroke="white" stroke-width="1.6" opacity="0.85"/><ellipse cx="16" cy="16" rx="11" ry="5.5" stroke="white" stroke-width="1.6" opacity="0.85" transform="rotate(60 16 16)"/><circle cx="26.2" cy="12.6" r="2" fill="white"/></svg>`;

const MESSAGES: Record<Exclude<LoginResult, 'ok' | 'totp'>, 'wrong' | 'locked' | 'failed'> = {
  wrong: 'wrong',
  locked: 'locked',
  failed: 'failed',
};

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

function shell(body: string): string {
  return `
    <div class="card" role="main">
      <div class="brand">
        <span class="mark">${ORBIT_MARK}</span>
        <span class="wordmark">Orbit</span>
      </div>
      ${body}
    </div>
    <p class="foot">${esc(t('foot'))}</p>
    <div class="lang" role="group" aria-label="${esc(t('language'))}">${(['en', 'pt'] as Lang[])
      .map((l) => `<button type="button" data-lang="${l}" aria-pressed="${getLang() === l}" title="${l === 'en' ? 'English' : 'Português'}">${l.toUpperCase()}</button>`)
      .join('')}</div>`;
}

function waiting(text: string): string {
  return shell(`<div class="waiting" aria-live="polite"><span class="spinner" aria-hidden="true"></span>${esc(text)}</div>`);
}

/** Runs the page: works out where the person is, then signs out, sends on, or shows a form. */
export async function start(root: HTMLElement, api: AuthApi, nav: Nav): Promise<Screen> {
  if (typeof document !== 'undefined') {
    document.documentElement.lang = getLang() === 'pt' ? 'pt-BR' : 'en';
    document.title = t('docTitle');
  }
  // The EN | PT switch under the card: remember the choice and show the page again.
  if (!root.dataset.langWired) {
    root.dataset.langWired = '1';
    root.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLElement>('[data-lang]');
      const lang = btn?.dataset.lang;
      if ((lang === 'en' || lang === 'pt') && lang !== getLang()) {
        setLang(lang);
        void start(root, api, nav);
      }
    });
  }
  root.innerHTML = waiting(t('loading'));
  let app: AppContext;
  let signedIn: boolean;
  try {
    const [a, u] = await Promise.all([api.app(), api.user()]);
    app = a;
    signedIn = u.authenticated;
  } catch {
    root.innerHTML = shell(`
      <h1>${esc(t('noConnTitle'))}</h1>
      <p class="lead">${esc(t('noConnLead'))}</p>
      <button class="primary" type="button" data-retry>${esc(t('retry'))}</button>`);
    root.querySelector('[data-retry]')!.addEventListener('click', () => void start(root, api, nav));
    return { kind: 'error', target: '' };
  }

  const domain = app.cookieDomain || nav.where.host.replace(/^auth\./, '');
  const home = homeUrl(domain, nav.where.protocol);
  let screen = decide(nav.where, signedIn, domain);

  if (screen.kind === 'go') {
    root.innerHTML = waiting(t('opening'));
    nav.replace(screen.url);
    return screen;
  }

  if (screen.kind === 'logout') {
    root.innerHTML = waiting(t('signingOut'));
    const ok = await api.logout();
    if (!ok) {
      showError(root, t('signOutFailed'), screen.target, home);
      return screen;
    }
    nav.rewrite(loginPath(screen.target, home));
    screen = { kind: 'login', target: screen.target, loggedOut: true };
  }

  if (screen.kind === 'error') {
    showError(root, t('somethingWrong'), screen.target, home);
    return screen;
  }

  if (screen.kind === 'unauthorized') {
    showLogin(root, api, nav, app, screen.target, {
      tone: 'warn',
      text: t('unauthorized', { account: esc(screen.account) }),
    });
    nav.rewrite(loginPath(screen.target, home));
    return screen;
  }

  showLogin(root, api, nav, app, screen.target, screen.loggedOut ? { tone: 'info', text: esc(t('signedOut')) } : null);
  return screen;
}

function showError(root: HTMLElement, text: string, target: string, home: string) {
  root.innerHTML = shell(`
    <h1>${esc(t('oops'))}</h1>
    <p class="lead">${esc(text)}</p>
    <a class="primary" href="${esc(loginPath(target, home))}">${esc(t('backToLogin'))}</a>`);
}

function showLogin(
  root: HTMLElement,
  api: AuthApi,
  nav: Nav,
  app: AppContext,
  target: string,
  notice: { tone: 'info' | 'warn'; text: string } | null,
) {
  const oauth = app.providers.filter((p) => !['local', 'ldap', 'tailscale'].includes(p.id));
  const password = app.providers.some((p) => p.id === 'local' || p.id === 'ldap');
  const none = oauth.length === 0 && !password;

  root.innerHTML = shell(`
    <h1>${esc(t('title'))}</h1>
    <p class="lead">${esc(t('lead'))}</p>
    ${notice ? `<div class="notice ${notice.tone}" role="status">${notice.text}</div>` : ''}
    <div class="notice warn" role="alert" data-error hidden></div>
    ${oauth
      .map(
        (p) => `<button class="provider" type="button" data-provider="${esc(p.id)}">
          ${p.id === 'google' ? GOOGLE_G : ''}<span>${esc(t('signInWith', { provider: p.name }))}</span></button>`,
      )
      .join('')}
    ${oauth.length && password ? `<div class="divider"><span>${esc(t('orPassword'))}</span></div>` : ''}
    ${password
      ? `<form data-form novalidate>
          <label>${esc(t('username'))}<input name="username" autocomplete="username" autocapitalize="none" spellcheck="false" required /></label>
          <label>${esc(t('password'))}<input name="password" type="password" autocomplete="current-password" required /></label>
          <button class="primary" type="submit">${esc(t('submit'))}</button>
        </form>`
      : ''}
    ${none ? `<p class="lead">${esc(t('noMethod'))}</p>` : ''}`);

  const error = root.querySelector<HTMLElement>('[data-error]')!;
  const busy = (on: boolean) => root.querySelectorAll('button, input').forEach((el) => ((el as HTMLButtonElement).disabled = on));
  const fail = (text: string) => {
    busy(false);
    error.textContent = text;
    error.hidden = false;
  };

  root.querySelectorAll<HTMLButtonElement>('[data-provider]').forEach((btn) =>
    btn.addEventListener('click', async () => {
      busy(true);
      btn.classList.add('loading');
      const url = await api.oauthUrl(btn.dataset.provider!, target);
      btn.classList.remove('loading');
      if (url) nav.replace(url);
      else fail(t('googleFailed'));
    }),
  );

  const form = root.querySelector<HTMLFormElement>('[data-form]');
  form?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const data = new FormData(form);
    const username = String(data.get('username') ?? '').trim();
    const pass = String(data.get('password') ?? '');
    if (!username || !pass) return fail(t('fillBoth'));
    busy(true);
    const submit = form.querySelector<HTMLButtonElement>('button[type=submit]')!;
    submit.classList.add('loading');
    const result = await api.login(username, pass);
    submit.classList.remove('loading');
    if (result === 'ok') {
      root.innerHTML = waiting(t('opening'));
      nav.replace(target);
    } else if (result === 'totp') {
      // Not used by the household, but tinyauth's own code screen still works if it's turned on.
      nav.replace(`/totp?${new URLSearchParams({ redirect_uri: target })}`);
    } else {
      fail(t(MESSAGES[result]));
      form.querySelector<HTMLInputElement>('input[name=password]')!.value = '';
      form.querySelector<HTMLInputElement>(result === 'wrong' ? 'input[name=password]' : 'input[name=username]')!.focus();
    }
  });
  form?.querySelector<HTMLInputElement>('input[name=username]')?.focus();
}
