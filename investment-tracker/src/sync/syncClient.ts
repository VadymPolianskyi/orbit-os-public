// Keeps this app's persisted stores in step with the Orbit sync server (sync-server/).
// SHARED FILE: the same copy lives in finance-tracker, investment-tracker, fitness-tracker
// and goals-tracker under src/sync/. Change all four together (the suite shares no code).
//
// The document an app syncs is simply its persisted Zustand stores, exactly as they sit in
// localStorage: `{ "<storage key>": { state, version }, ... }`. So syncing needs no
// knowledge of any store's shape, writing a document back is writing those keys, and each
// store's own persist `migrate` still runs when an older document arrives.
//
// Life cycle:
//   boot()     before any store module loads: fetch who I am and the document, and write
//              it into localStorage so the stores hydrate from it.
//   attach()   once the stores exist: save local changes (debounced), poll for other
//              people's, merge when both changed (mergeDocs), retry while offline.
import { deepEqual, mergeDocs, type Json } from './merge';

export type AppName = 'finance' | 'investment' | 'fitness' | 'goals';
export type Doc = Record<string, Json>;

export interface Person {
  id: string;
  name: string;
}
export interface Me extends Person {
  people: Person[];
}

/** The slice of a persisted Zustand store this module uses. */
export interface PersistedStore {
  subscribe: (listener: () => void) => () => void;
  persist: { rehydrate: () => Promise<void> | void };
}

export interface SyncOptions {
  app: AppName;
  kind: 'shared' | 'person';
  /** The localStorage keys of every store that belongs to the document. */
  keys: string[];
  /** Whose document to open, when not my own (fitness's view-only switch). */
  viewScope?: string | null;
  /** What a brand-new document starts as (e.g. goals' habits, so its legacy seed never shows). */
  emptyDoc?: Doc;
  /**
   * When the server has no document yet and this browser holds real data, upload it once
   * ("adopt"). This is how the owner's data first reached the server; every app now passes
   * false, since the first browser to connect wins, stale or not. Never merges into an
   * existing document.
   */
  allowAdopt?: boolean;
  /** Last touch on adopted data before upload (finance marks every spending as the owner's). */
  prepareAdopt?: (doc: Doc, me: Me) => Doc;
  /** Dev only: act as this person (sent as X-Orbit-Dev-User; ignored by a production server). */
  devUser?: string | null;
  baseUrl?: string;
  storage?: Storage;
  fetchImpl?: typeof fetch;
  debounceMs?: number;
  pollMs?: number;
  /** True while nobody can see this app (parked in the hub): it then polls only every `parkedPollMs`. */
  isParked?: () => boolean;
  parkedPollMs?: number;
  retryMs?: number;
  /** Sets timers; injectable for tests. */
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (handle: unknown) => void;
}

export type SyncState = 'starting' | 'synced' | 'saving' | 'offline' | 'blocked' | 'readonly';

export interface SyncStatus {
  state: SyncState;
  me: Me | null;
  /** The document being shown: 'shared' or a person id. */
  scope: string | null;
  readOnly: boolean;
  lastSyncedAt: string | null;
  /** Why saving is blocked (the server refused a save that drops most of a list). */
  blocked: { key: string; before: number; after: number } | null;
  /** Who saved the version on screen last. */
  updatedBy: string | null;
}

export type BootSource = 'server' | 'new' | 'adopted' | 'offline';

export interface BootResult {
  source: BootSource;
  me: Me | null;
  scope: string | null;
  readOnly: boolean;
}

interface Meta {
  scope: string;
  rev: number;
  /** Local changes not yet accepted by the server. */
  dirty: boolean;
}

interface RemoteDoc {
  rev: number;
  data: Doc;
  updatedBy?: string;
  updatedAt?: string;
}

class HttpError extends Error {
  status: number;
  body: Record<string, unknown>;
  constructor(status: number, body: Record<string, unknown>) {
    super(`HTTP ${status}`);
    this.status = status;
    this.body = body;
  }
}

const isRecord = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v);

export function createSyncClient(options: SyncOptions) {
  const {
    app,
    kind,
    keys,
    viewScope = null,
    emptyDoc = {},
    allowAdopt = false,
    prepareAdopt,
    devUser = null,
    baseUrl = '/__sync',
    debounceMs = 1500,
    pollMs = 10_000,
    isParked = () => false,
    parkedPollMs = 60_000,
    retryMs = 10_000,
  } = options;
  // globalThis, not window: importing this module must not crash where there is no DOM (node tests).
  const storage = options.storage ?? (globalThis.localStorage as Storage);
  const doFetch = options.fetchImpl ?? ((...args: Parameters<typeof fetch>) => fetch(...args));
  const setTimer = options.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
  const clearTimer = options.clearTimer ?? ((h) => clearTimeout(h as ReturnType<typeof setTimeout>));
  const metaKey = `orbit-sync:${app}`;
  /** Who was signed in at the last online boot: tells an offline start whose data this is. */
  const lastMeKey = `orbit-sync:${app}:me`;

  let status: SyncStatus = {
    state: 'starting',
    me: null,
    scope: null,
    readOnly: false,
    lastSyncedAt: null,
    blocked: null,
    updatedBy: null,
  };
  const listeners = new Set<() => void>();
  function setStatus(patch: Partial<SyncStatus>) {
    status = { ...status, ...patch };
    listeners.forEach((l) => l());
  }

  let scope: string | null = null;
  let readOnly = false;
  let baseRev = 0;
  /** The server's data at baseRev: the common ancestor for a merge. */
  let baseData: Doc | undefined;
  let online = false;
  let stores: PersistedStore[] = [];
  let applying = false;
  let pushing = false;
  let pushAgain = false;
  let forceNext = false;
  let pushTimer: unknown = null;
  let pollTimer: unknown = null;
  let retryTimer: unknown = null;
  let stopped = false;

  // ---- storage --------------------------------------------------------------

  function snapshot(): Doc {
    const doc: Doc = {};
    for (const key of keys) {
      const raw = storage.getItem(key);
      if (raw === null) continue;
      try {
        doc[key] = JSON.parse(raw) as Json;
      } catch {
        // An unreadable value isn't data worth syncing.
      }
    }
    return doc;
  }

  function writeDoc(doc: Doc) {
    for (const key of keys) {
      if (doc[key] === undefined) storage.removeItem(key);
      else storage.setItem(key, JSON.stringify(doc[key]));
    }
  }

  async function applyDoc(doc: Doc) {
    applying = true;
    try {
      writeDoc(doc);
      for (const store of stores) await store.persist.rehydrate();
    } finally {
      applying = false;
    }
  }

  function readMeta(): Meta | null {
    try {
      const parsed: unknown = JSON.parse(storage.getItem(metaKey) ?? 'null');
      if (isRecord(parsed) && typeof parsed.scope === 'string' && typeof parsed.rev === 'number') {
        return { scope: parsed.scope, rev: parsed.rev, dirty: parsed.dirty === true };
      }
    } catch {
      // fall through
    }
    return null;
  }

  function writeMeta(dirty: boolean) {
    if (!scope) return;
    storage.setItem(metaKey, JSON.stringify({ scope, rev: baseRev, dirty } satisfies Meta));
  }

  // ---- http -----------------------------------------------------------------

  async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (devUser) headers['X-Orbit-Dev-User'] = devUser;
    const res = await doFetch(`${baseUrl}${path}`, {
      method,
      headers,
      credentials: 'same-origin',
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    let parsed: unknown;
    try {
      parsed = await res.json();
    } catch {
      // Not JSON: e.g. a dev server answering an unknown path with index.html.
      throw new HttpError(res.status === 200 ? 502 : res.status, {});
    }
    if (!res.ok) throw new HttpError(res.status, isRecord(parsed) ? parsed : {});
    return parsed as T;
  }

  const docPath = (of: string | null = scope) => `/docs/${app}/${of}`;

  async function fetchDoc(since?: number, of: string | null = scope): Promise<RemoteDoc | null | 'unchanged'> {
    try {
      const doc = await request<RemoteDoc & { unchanged?: boolean }>(
        'GET',
        since === undefined ? docPath(of) : `${docPath(of)}?since=${since}`
      );
      if (doc.unchanged) return 'unchanged';
      return doc;
    } catch (err) {
      if (err instanceof HttpError && err.status === 404) return null;
      throw err;
    }
  }

  async function fetchRev(rev: number): Promise<Doc | undefined> {
    if (rev < 1) return undefined;
    try {
      return (await request<RemoteDoc>('GET', `${docPath()}/rev/${rev}`)).data;
    } catch {
      return undefined; // pruned from history: merge with no common base (keeps both sides' items)
    }
  }

  // ---- boot -----------------------------------------------------------------

  async function boot(): Promise<BootResult> {
    let me: Me;
    // The document is asked for together with /me, not after it: one round trip less on
    // every start. Which document is only a guess for a person's own (whoever was signed in
    // here last); the answer is used only if /me then confirms it.
    const guess = kind === 'shared' ? 'shared' : viewScope || storage.getItem(lastMeKey);
    const early = guess ? fetchDoc(undefined, guess) : null;
    early?.catch(() => undefined); // handled where it is awaited, or not needed at all
    try {
      me = await request<Me>('GET', '/me');
    } catch {
      return startOffline();
    }
    scope = kind === 'shared' ? 'shared' : viewScope && viewScope !== me.id ? viewScope : me.id;
    readOnly = kind === 'person' && scope !== me.id;
    setStatus({ me, scope, readOnly });
    try {
      storage.setItem(lastMeKey, me.id);
    } catch {
      /* storage full: only the offline read-only guard below loses its hint */
    }
    try {
      const source = await reconcile(false, scope === guess ? early : null);
      online = true;
      setStatus({ state: readOnly ? 'readonly' : 'synced', lastSyncedAt: new Date().toISOString() });
      return { source, me, scope, readOnly };
    } catch {
      return startOffline(me);
    }
  }

  function startOffline(me: Me | null = null): BootResult {
    online = false;
    const meta = readMeta();
    if (!scope) scope = meta?.scope ?? (kind === 'shared' ? 'shared' : null);
    // Per-person data left in this browser by viewing someone else (fitness's switch), or
    // by another person signed in here: show it, never edit it as if it were mine.
    const lastMe = me?.id ?? storage.getItem(lastMeKey);
    if (kind === 'person' && scope && scope !== lastMe) readOnly = true;
    baseRev = meta && meta.scope === scope ? meta.rev : 0;
    baseData = undefined;
    setStatus({ state: 'offline', me, scope, readOnly });
    return { source: 'offline', me, scope, readOnly };
  }

  /**
   * Brings local storage in line with the server. `live` = the stores already exist (a
   * reconnect after starting offline), so changes go through applyDoc.
   */
  async function reconcile(live: boolean, early: ReturnType<typeof fetchDoc> | null = null): Promise<BootSource> {
    const meta = readMeta();
    const mine = meta && meta.scope === scope && !readOnly ? meta : null;
    const fetched = await (early ?? fetchDoc());
    const remote = fetched === 'unchanged' ? null : fetched;
    const write = (doc: Doc) => (live ? applyDoc(doc) : (writeDoc(doc), Promise.resolve()));

    if (remote) {
      setStatus({ updatedBy: remote.updatedBy ?? null });
      if (mine?.dirty) {
        // Changes made here that never reached the server (closed while offline).
        const local = snapshot();
        const base = mine.rev === remote.rev ? remote.data : await fetchRev(mine.rev);
        const merged = mergeDocs(base, local, remote.data) as Doc;
        baseRev = remote.rev;
        baseData = remote.data;
        await write(merged);
        writeMeta(!deepEqual(merged, remote.data));
        return 'server';
      }
      // A browser that never synced takes the server copy, whatever it holds. Never merge
      // it in: on 2026-12-16 that turned a stale test browser's copy (sample seed, deleted
      // transactions) into the household's data. Its own copy stays in its disk backups.
      baseRev = remote.rev;
      baseData = remote.data;
      await write(remote.data);
      writeMeta(false);
      return 'server';
    }

    // The server has no document for this scope yet.
    baseRev = 0;
    const local = snapshot();
    if (!readOnly && allowAdopt && !devUser && hasData(local) && (!meta || meta.scope === scope) && status.me) {
      const adopted = prepareAdopt ? prepareAdopt(local, status.me) : local;
      baseData = undefined;
      await write(adopted);
      writeMeta(true);
      await pushOnce(); // upload right away, so a second tab sees it
      return 'adopted';
    }
    // Never upload whatever this browser happened to hold (sample seed, someone else's
    // cache): start from the empty document.
    baseData = {};
    await write(emptyDoc);
    writeMeta(Object.keys(emptyDoc).length > 0);
    return 'new';
  }

  function hasData(doc: Doc): boolean {
    return Object.values(doc).some((v) => {
      const state = isRecord(v) ? v.state : undefined;
      return isRecord(state) && Object.values(state).some((x) => (Array.isArray(x) ? x.length > 0 : isRecord(x) && Object.keys(x).length > 0));
    });
  }

  // ---- live sync --------------------------------------------------------------

  function attach(persistedStores: PersistedStore[]) {
    stores = persistedStores;
    const unsubs = stores.map((s) =>
      s.subscribe(() => {
        if (applying || readOnly) return;
        writeMeta(true);
        schedulePush(debounceMs);
      })
    );
    const onVisible = () => {
      if (document.visibilityState === 'visible') void poll();
      else void flush();
    };
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisible);
    schedulePoll(!online ? retryMs : isParked() ? parkedPollMs : pollMs);
    if (readMeta()?.dirty && !readOnly) schedulePush(0);
    return () => {
      stopped = true;
      unsubs.forEach((u) => u());
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisible);
      [pushTimer, pollTimer, retryTimer].forEach((t) => t !== null && clearTimer(t));
    };
  }

  function schedulePush(ms: number) {
    if (readOnly || stopped) return;
    if (pushTimer !== null) clearTimer(pushTimer);
    pushTimer = setTimer(() => {
      pushTimer = null;
      void pushOnce();
    }, ms);
  }

  function schedulePoll(ms: number) {
    if (stopped) return;
    if (pollTimer !== null) clearTimer(pollTimer);
    pollTimer = setTimer(() => {
      pollTimer = null;
      // Nobody is looking: coming back to the tab polls at once (onVisible).
      const hidden = typeof document !== 'undefined' && document.visibilityState === 'hidden';
      void (hidden ? Promise.resolve() : poll()).finally(() => schedulePoll(!online ? retryMs : isParked() ? parkedPollMs : pollMs));
    }, ms);
  }

  async function pushOnce(): Promise<void> {
    if (readOnly || !scope) return;
    if (pushing) {
      pushAgain = true;
      return;
    }
    if (!online && stores.length) {
      // Started offline: reconnect first, so the merge has the server's view.
      await reconnect();
      if (!online) return;
    }
    pushing = true;
    try {
      for (let attempt = 0; attempt < 5; attempt++) {
        const local = snapshot();
        if (baseData !== undefined && deepEqual(local, baseData)) {
          writeMeta(false);
          setStatus({ state: 'synced', blocked: null });
          return;
        }
        setStatus({ state: 'saving' });
        const force = forceNext;
        try {
          const res = await request<{ rev: number; updatedBy?: string }>('PUT', docPath(), {
            baseRev,
            data: local,
            ...(force ? { force: true } : {}),
          });
          forceNext = false;
          baseRev = res.rev;
          baseData = local;
          const stillSame = deepEqual(snapshot(), local);
          writeMeta(!stillSame);
          setStatus({ state: 'synced', blocked: null, lastSyncedAt: new Date().toISOString(), updatedBy: res.updatedBy ?? null });
          if (!stillSame) continue; // edited while the save was in flight
          return;
        } catch (err) {
          if (err instanceof HttpError && err.status === 409 && err.body.error === 'shrunk') {
            setStatus({ state: 'blocked', blocked: (err.body.shrink as SyncStatus['blocked']) ?? null });
            return;
          }
          if (err instanceof HttpError && err.status === 409) {
            // Someone saved first: merge their version with mine, then try again.
            const theirs = (isRecord(err.body.data) ? err.body.data : {}) as Doc;
            const mineNow = snapshot();
            const merged = mergeDocs(baseData, mineNow, theirs) as Doc;
            baseRev = Number(err.body.rev) || 0;
            baseData = theirs;
            setStatus({ updatedBy: typeof err.body.updatedBy === 'string' ? err.body.updatedBy : status.updatedBy });
            if (!deepEqual(merged, mineNow)) await applyDoc(merged);
            continue;
          }
          goOffline();
          return;
        }
      }
    } finally {
      pushing = false;
      if (pushAgain) {
        pushAgain = false;
        schedulePush(0);
      }
    }
  }

  async function poll(): Promise<void> {
    if (!scope || stopped) return;
    if (!online) {
      await reconnect();
      return;
    }
    if (pushing) return;
    let remote: RemoteDoc | null | 'unchanged';
    try {
      remote = await fetchDoc(baseRev);
    } catch {
      goOffline();
      return;
    }
    if (remote === 'unchanged' || remote === null || pushing) return;
    const local = snapshot();
    const untouched = baseData !== undefined && deepEqual(local, baseData);
    const next = untouched || readOnly ? remote.data : (mergeDocs(baseData, local, remote.data) as Doc);
    baseRev = remote.rev;
    baseData = remote.data;
    setStatus({ updatedBy: remote.updatedBy ?? null, lastSyncedAt: new Date().toISOString() });
    if (!deepEqual(next, local)) await applyDoc(next);
    if (!readOnly && !deepEqual(next, remote.data)) {
      writeMeta(true);
      schedulePush(0);
    } else {
      writeMeta(false);
    }
  }

  async function reconnect() {
    if (stopped) return;
    try {
      if (!status.me) {
        const me = await request<Me>('GET', '/me');
        scope = kind === 'shared' ? 'shared' : viewScope && viewScope !== me.id ? viewScope : me.id;
        readOnly = kind === 'person' && scope !== me.id;
        setStatus({ me, scope, readOnly });
      }
      await reconcile(true);
      online = true;
      setStatus({ state: readOnly ? 'readonly' : 'synced', lastSyncedAt: new Date().toISOString() });
      if (readMeta()?.dirty) schedulePush(0);
    } catch {
      goOffline();
    }
  }

  function goOffline() {
    online = false;
    setStatus({ state: 'offline' });
    if (retryTimer !== null) clearTimer(retryTimer);
    retryTimer = setTimer(() => {
      retryTimer = null;
      void reconnect();
    }, retryMs);
  }

  /** Saves pending changes now (before switching views, when the tab hides). */
  async function flush(): Promise<void> {
    if (readOnly) return;
    if (pushTimer !== null) {
      clearTimer(pushTimer);
      pushTimer = null;
    }
    if (readMeta()?.dirty || (baseData !== undefined && !deepEqual(snapshot(), baseData))) await pushOnce();
  }

  /** The user confirmed that the big deletion the server refused was intended. */
  async function forceSave(): Promise<void> {
    forceNext = true;
    await pushOnce();
  }

  return {
    boot,
    attach,
    flush,
    forceSave,
    poll,
    getStatus: () => status,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

export type SyncClient = ReturnType<typeof createSyncClient>;
