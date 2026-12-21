// Test helpers for the sync client: an in-memory sync server with the same rules as
// sync-server/ (rev, 409, permissions, dev person header), memory storage, manual timers.
// SHARED FILE: same copy in every app that has src/sync/. Used by tests only.
import { createStore } from 'zustand/vanilla';
import { persist, createJSONStorage } from 'zustand/middleware';
import type { Doc } from './syncClient';

export class MemoryStorage implements Storage {
  private map = new Map<string, string>();
  get length() {
    return this.map.size;
  }
  clear() {
    this.map.clear();
  }
  getItem(key: string) {
    return this.map.has(key) ? (this.map.get(key) as string) : null;
  }
  key(i: number) {
    return [...this.map.keys()][i] ?? null;
  }
  removeItem(key: string) {
    this.map.delete(key);
  }
  setItem(key: string, value: string) {
    this.map.set(key, String(value));
  }
}

interface StoredDoc {
  rev: number;
  data: Doc;
  updatedBy: string;
  history: Map<number, Doc>;
}

const PERSON_APPS: Record<string, { othersCanRead: boolean }> = {
  fitness: { othersCanRead: true },
  goals: { othersCanRead: false },
};

export class FakeSyncServer {
  docs = new Map<string, StoredDoc>();
  people = [
    { id: 'vadym', name: 'Vadym Polianskyi' },
    { id: 'joyce', name: 'Joyce Example' },
  ];
  offline = false;
  requests: { method: string; path: string; person: string; body?: unknown }[] = [];
  /** Runs right before a PUT is handled: simulates someone else saving in between. */
  beforePut: (() => void) | null = null;

  /** fetch() as seen by `person` (default: the dev user, vadym). */
  fetchFor(person = 'vadym'): typeof fetch {
    return (async (input: RequestInfo | URL, init?: RequestInit) => {
      if (this.offline) throw new TypeError('Failed to fetch');
      const url = new URL(String(input), 'http://app.test');
      const headers = (init?.headers ?? {}) as Record<string, string>;
      const who = headers['X-Orbit-Dev-User'] ?? person;
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;
      const method = init?.method ?? 'GET';
      this.requests.push({ method, path: url.pathname + url.search, person: who, body });
      const [status, json] = this.handle(method, url, who, body);
      return new Response(JSON.stringify(json), { status, headers: { 'Content-Type': 'application/json' } });
    }) as typeof fetch;
  }

  /** Saves a document directly, as another device would. */
  seed(app: string, scope: string, data: Doc, updatedBy = 'vadym') {
    const key = `${app}/${scope}`;
    const current = this.docs.get(key);
    const rev = (current?.rev ?? 0) + 1;
    const history = current?.history ?? new Map<number, Doc>();
    history.set(rev, structuredClone(data));
    this.docs.set(key, { rev, data: structuredClone(data), updatedBy, history });
    return rev;
  }

  doc(app: string, scope: string) {
    return this.docs.get(`${app}/${scope}`);
  }

  private handle(method: string, url: URL, who: string, body: { baseRev?: number; data?: Doc; force?: boolean } | undefined): [number, unknown] {
    const me = this.people.find((p) => p.id === who);
    if (!me) return [403, { error: 'unknown person' }];
    const path = url.pathname.replace(/^\/__sync/, '');
    if (path === '/me') return [200, { ...me, people: this.people }];
    const m = path.match(/^\/docs\/([a-z]+)\/([a-z]+)(?:\/rev\/(\d+))?$/);
    if (!m) return [404, { error: 'not found' }];
    const [, app, scope, rev] = m;
    const personApp = PERSON_APPS[app];
    if (personApp && scope !== me.id && (method === 'PUT' || !personApp.othersCanRead)) return [403, { error: 'not yours' }];
    const key = `${app}/${scope}`;
    const current = this.docs.get(key);
    if (method === 'GET') {
      if (rev) {
        const old = current?.history.get(Number(rev));
        return old ? [200, { rev: Number(rev), data: old }] : [404, { error: 'revision not kept' }];
      }
      if (!current) return [404, { error: 'no document yet', rev: 0 }];
      const since = url.searchParams.get('since');
      if (since !== null && Number(since) === current.rev) return [200, { rev: current.rev, unchanged: true }];
      return [200, { rev: current.rev, data: current.data, updatedBy: current.updatedBy }];
    }
    if (method === 'PUT') {
      this.beforePut?.();
      this.beforePut = null;
      const latest = this.docs.get(key);
      const currentRev = latest?.rev ?? 0;
      if (body?.baseRev !== currentRev) {
        return [409, { error: 'stale', rev: currentRev, data: latest?.data ?? null, updatedBy: latest?.updatedBy }];
      }
      const newRev = this.seed(app, scope, body.data as Doc, me.id);
      return [200, { rev: newRev, updatedBy: me.id }];
    }
    return [405, { error: 'method' }];
  }
}

/** Timers the test runs by hand. `tick()` runs what is due now and lets promises settle. */
export class ManualTimers {
  private queue = new Map<number, () => void>();
  private next = 1;
  set = (fn: () => void) => {
    const id = this.next++;
    this.queue.set(id, fn);
    return id;
  };
  clear = (handle: unknown) => {
    this.queue.delete(handle as number);
  };
  get pending() {
    return this.queue.size;
  }
  async tick(rounds = 1) {
    for (let r = 0; r < rounds; r++) {
      const due = [...this.queue.entries()];
      this.queue.clear();
      for (const [, fn] of due) fn();
      await settle();
    }
  }
}

export async function settle() {
  for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 0));
}

/** A real persisted Zustand store over `storage`, like the apps' stores. */
export function makeListStore(storage: Storage, name: string, version = 1) {
  return createStore<{ items: { id: string; [k: string]: unknown }[] }>()(
    persist(() => ({ items: [] as { id: string; [k: string]: unknown }[] }), {
      name,
      version,
      storage: createJSONStorage(() => storage),
    })
  );
}
