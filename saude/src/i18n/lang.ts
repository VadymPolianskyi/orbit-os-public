// Which language the suite speaks to the person using it: English or Brazilian Portuguese.
// SHARED FILE: identical in every app (src/i18n/lang.ts); edit one and copy it to the others.
//
// The choice belongs to the person, not the browser: sync-server keeps it (GET /__sync/me
// answers `lang`, PUT /__sync/prefs saves it), so it follows them to every device.
// localStorage only remembers it so the next load starts in the right language.
// While embedded, the hub is the source of truth, exactly like the theme: it broadcasts
// `{source:'orbit-hub', type:'orbit:lang', lang}`, and an app that changes it posts the
// same message up so the hub and every other app follow.
import { useSyncExternalStore } from 'react';

export type Lang = 'en' | 'pt';
export const LANGS: readonly Lang[] = ['en', 'pt'];
export const LANG_STORAGE_KEY = 'orbit-lang';
export const LANG_MESSAGE_TYPE = 'orbit:lang';

export function isLang(value: unknown): value is Lang {
  return value === 'en' || value === 'pt';
}

function storedLang(): Lang | null {
  try {
    const raw = localStorage.getItem(LANG_STORAGE_KEY);
    return isLang(raw) ? raw : null;
  } catch {
    return null;
  }
}

/** Before anybody told us: the last choice on this browser, else the browser's language. */
function initialLang(): Lang {
  const stored = storedLang();
  if (stored) return stored;
  const nav = typeof navigator !== 'undefined' ? navigator.language || '' : '';
  return nav.toLowerCase().startsWith('pt') ? 'pt' : 'en';
}

let current: Lang = initialLang();
const listeners = new Set<() => void>();

function apply(lang: Lang) {
  try {
    localStorage.setItem(LANG_STORAGE_KEY, lang);
  } catch {
    /* private mode: the choice lives for this page only */
  }
  if (typeof document !== 'undefined') document.documentElement.lang = lang === 'pt' ? 'pt-BR' : 'en';
}
apply(current);

export function getLang(): Lang {
  return current;
}

/** BCP 47 locale for Intl / toLocale*String: dates, month and weekday names. */
export function locale(lang: Lang = current): 'en-US' | 'pt-BR' {
  return lang === 'pt' ? 'pt-BR' : 'en-US';
}

export function subscribeLang(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The current language, re-rendering on change. App roots key their tree by it. */
export function useLang(): Lang {
  return useSyncExternalStore(subscribeLang, getLang, getLang);
}

interface LangOptions {
  /** This app's message source, e.g. 'orbit-fitness'. */
  source: string;
  /** Post a message to the hub (no-op when standalone). */
  postToHub?: (message: unknown) => void;
  /** Is this message from the trusted hub? */
  isFromHub?: (e: MessageEvent) => boolean;
  /** Where /__sync lives; '' = same origin (Caddy and the Vite dev proxy route it). */
  syncBase?: string;
  fetchImpl?: typeof fetch;
}

let options: LangOptions = { source: 'orbit' };

/** Switch without telling anybody (a message from the hub, or the server's answer). */
function adopt(lang: Lang) {
  if (lang === current) return;
  current = lang;
  apply(lang);
  listeners.forEach((l) => l());
}

/**
 * The person picked a language here: switch, save it as theirs on the server, and tell the
 * hub (which passes it on to every other app). Returns the save, for tests.
 */
export function setLang(lang: Lang): Promise<void> {
  if (!isLang(lang)) return Promise.resolve();
  adopt(lang);
  options.postToHub?.({ source: options.source, type: LANG_MESSAGE_TYPE, lang });
  return savePreference(lang);
}

/** Save the person's choice on the sync server. Fails quietly: no server, no saving. */
export function savePreference(lang: Lang): Promise<void> {
  const doFetch = options.fetchImpl ?? (typeof fetch !== 'undefined' ? fetch : null);
  if (!doFetch) return Promise.resolve();
  return doFetch(`${options.syncBase ?? ''}/__sync/prefs`, {
    method: 'PUT',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ lang }),
  }).then(
    () => undefined,
    () => undefined,
  );
}

/** Take the language the sync server has for this person (from a /me answer). */
export function adoptFromMe(me: unknown): void {
  const lang = (me as { lang?: unknown } | null)?.lang;
  if (isLang(lang)) adopt(lang);
}

let started = false;

/**
 * Start following the person's language: listen to the hub, and ask the sync server.
 * Call once from main.tsx before rendering. Pass `askServer: false` when the app's own
 * sync boot already fetched /me (then call adoptFromMe with its answer).
 */
export function initLang(opts: LangOptions & { askServer?: boolean }): Promise<void> {
  options = opts;
  if (started) return Promise.resolve();
  started = true;
  if (typeof window !== 'undefined') {
    window.addEventListener('message', (e: MessageEvent) => {
      const d = e.data as { type?: unknown; source?: unknown; lang?: unknown } | null;
      if (!d || d.type !== LANG_MESSAGE_TYPE || d.source === opts.source) return;
      if (opts.isFromHub && !opts.isFromHub(e)) return;
      if (isLang(d.lang)) adopt(d.lang);
    });
  }
  if (opts.askServer === false) return Promise.resolve();
  const doFetch = opts.fetchImpl ?? (typeof fetch !== 'undefined' ? fetch : null);
  if (!doFetch) return Promise.resolve();
  return doFetch(`${opts.syncBase ?? ''}/__sync/me`, {
    credentials: 'same-origin',
    headers: { Accept: 'application/json' },
  })
    .then((r) => (r.ok ? r.json() : null))
    .then(adoptFromMe, () => undefined);
}

// ---------------------------------------------------------------------------------------
// Dictionaries

export type Dict = Record<string, string>;
export type Vars = Record<string, string | number>;

/**
 * One area's strings, English and Portuguese side by side. The Portuguese object must
 * have exactly the English keys (TypeScript refuses a missing or extra one).
 */
export function defineDict<const E extends Dict>(en: E, pt: { [K in keyof E]: string }): { en: E; pt: { [K in keyof E]: string } } {
  return { en, pt };
}

/** Fill `{name}` placeholders. */
export function interpolate(text: string, vars?: Vars): string {
  if (!vars) return text;
  return text.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
}

/**
 * Build this app's `t()` from its merged dictionaries. `t(key, vars)` reads the current
 * language at call time, so call it while rendering (never at module load).
 * Plurals: give `key_one` and `key_other` and call `t('key', { count })`.
 */
export function makeT<K extends string>(dicts: { en: Record<K, string>; pt: Record<K, string> }) {
  type BaseKey = K extends `${infer B}_one` ? B : K extends `${infer B}_other` ? B : K;
  return function t(key: K | BaseKey, vars?: Vars): string {
    const table = dicts[current] as Record<string, string>;
    let k: string = key;
    if (vars && typeof vars.count === 'number' && !(k in table)) {
      k = `${key}_${vars.count === 1 ? 'one' : 'other'}`;
    }
    const text = table[k] ?? (dicts.en as Record<string, string>)[k] ?? k;
    return interpolate(text, vars);
  };
}
