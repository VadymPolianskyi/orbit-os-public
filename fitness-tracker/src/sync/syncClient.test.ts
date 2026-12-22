// SHARED TEST: same copy in every app that has src/sync/.
import { describe, it, expect, beforeEach } from 'vitest';
import { createSyncClient, type SyncOptions, type Doc } from './syncClient';
import { FakeSyncServer, ManualTimers, MemoryStorage, makeListStore, settle } from './syncTestKit';

const KEY = 'test-items';
const ver = (items: { id: string; [k: string]: unknown }[], version = 1): Doc => ({ [KEY]: { state: { items }, version } as never });
const itemIds = (doc: Doc | undefined) => ((doc?.[KEY] as { state: { items: { id: string }[] } } | undefined)?.state.items ?? []).map((i) => i.id);

let server: FakeSyncServer;

/** One browser: its own storage, store, timers and sync client. */
function device(person = 'vadym', opts: Partial<SyncOptions> = {}) {
  const storage = new MemoryStorage();
  const timers = new ManualTimers();
  const make = () =>
    createSyncClient({
      app: 'finance',
      kind: 'shared',
      keys: [KEY],
      storage,
      fetchImpl: server.fetchFor(person),
      setTimer: timers.set,
      clearTimer: timers.clear,
      ...opts,
    });
  const client = make();
  let store: ReturnType<typeof makeListStore> | null = null;
  return {
    storage,
    timers,
    client,
    /** Loads the stores the way main.tsx does after boot. */
    start() {
      store = makeListStore(storage, KEY);
      return client.attach([store]);
    },
    get store() {
      if (!store) throw new Error('start() first');
      return store;
    },
    ids: () => (store ? store.getState().items.map((i) => i.id) : []),
    add(id: string, extra: Record<string, unknown> = {}) {
      this.store.setState((s) => ({ items: [...s.items, { id, ...extra }] }));
    },
    remove(id: string) {
      this.store.setState((s) => ({ items: s.items.filter((i) => i.id !== id) }));
    },
    edit(id: string, patch: Record<string, unknown>) {
      this.store.setState((s) => ({ items: s.items.map((i) => (i.id === id ? { ...i, ...patch } : i)) }));
    },
  };
}

beforeEach(() => {
  server = new FakeSyncServer();
});

describe('boot', () => {
  it('loads the server document into storage before the stores hydrate', async () => {
    server.seed('finance', 'shared', ver([{ id: 'a' }, { id: 'b' }]), 'joyce');
    const d = device();
    const result = await d.client.boot();
    expect(result).toMatchObject({ source: 'server', scope: 'shared', readOnly: false, me: { id: 'vadym' } });
    d.start();
    expect(d.ids()).toEqual(['a', 'b']);
    expect(d.client.getStatus()).toMatchObject({ state: 'synced', updatedBy: 'joyce' });
  });

  it('replaces whatever the browser held (sample seed, an older cache) with the server copy', async () => {
    server.seed('finance', 'shared', ver([{ id: 'real' }]));
    const d = device();
    d.storage.setItem(KEY, JSON.stringify({ state: { items: [{ id: 'sample' }] }, version: 1 }));
    await d.client.boot();
    d.start();
    expect(d.ids()).toEqual(['real']);
  });

  it('with no shared document yet, starts empty and never uploads local leftovers', async () => {
    const d = device();
    d.storage.setItem(KEY, JSON.stringify({ state: { items: [{ id: 'sample' }] }, version: 1 }));
    const result = await d.client.boot();
    expect(result.source).toBe('new');
    d.start();
    expect(d.ids()).toEqual([]);
    await d.timers.tick(3);
    expect(server.requests.some((r) => r.method === 'PUT')).toBe(false);
  });

  it('dev adopt: uploads real local data once, prepared by the app', async () => {
    const d = device('vadym', {
      allowAdopt: true,
      prepareAdopt: (doc, me) => ({ ...doc, [KEY]: { ...(doc[KEY] as object), adoptedBy: me.id } as never }),
    });
    d.storage.setItem(KEY, JSON.stringify({ state: { items: [{ id: 'mine' }] }, version: 1 }));
    const result = await d.client.boot();
    expect(result.source).toBe('adopted');
    expect(itemIds(server.doc('finance', 'shared')?.data)).toEqual(['mine']);
    expect((server.doc('finance', 'shared')?.data[KEY] as { adoptedBy: string }).adoptedBy).toBe('vadym');

    // A device that has synced before just takes the server copy.
    const again = device('vadym', { allowAdopt: true });
    again.storage.setItem('orbit-sync:finance', JSON.stringify({ scope: 'shared', rev: 1, dirty: false }));
    again.storage.setItem(KEY, JSON.stringify({ state: { items: [{ id: 'mine' }] }, version: 1 }));
    expect((await again.client.boot()).source).toBe('server');
  });

  it('a never-synced browser never merges its copy into an existing document (2026-12-16)', async () => {
    // What happened: a test browser holding the sample seed and an October copy uploaded
    // first, and the owner's real browser was then MERGED into it: 211 sample entries and
    // 92 deleted transactions came back, and 18 real items took the stale values.
    server.seed('finance', 'shared', ver([{ id: 'from-stale-browser' }]));
    const before = server.doc('finance', 'shared')?.rev;
    const chrome = device('vadym', { allowAdopt: true });
    chrome.storage.setItem(KEY, JSON.stringify({ state: { items: [{ id: 'real-1' }, { id: 'real-2' }] }, version: 1 }));
    expect((await chrome.client.boot()).source).toBe('server');
    chrome.start();
    await chrome.timers.tick(3);
    expect(itemIds(server.doc('finance', 'shared')?.data)).toEqual(['from-stale-browser']);
    expect(server.doc('finance', 'shared')?.rev).toBe(before);
    expect(server.requests.some((r) => r.method === 'PUT')).toBe(false);
  });

  it('production (no adopt): a browser with leftover data takes the server copy', async () => {
    server.seed('finance', 'shared', ver([{ id: 'server' }]));
    const other = device('vadym');
    other.storage.setItem(KEY, JSON.stringify({ state: { items: [{ id: 'sample-seed' }] }, version: 1 }));
    expect((await other.client.boot()).source).toBe('server');
    other.start();
    expect(other.ids()).toEqual(['server']);
  });

  it('never adopts while acting as another person, or when the browser has nothing', async () => {
    const asJoyce = device('vadym', { allowAdopt: true, devUser: 'joyce' });
    asJoyce.storage.setItem(KEY, JSON.stringify({ state: { items: [{ id: 'vadyms' }] }, version: 1 }));
    expect((await asJoyce.client.boot()).source).toBe('new');
    const empty = device('vadym', { allowAdopt: true });
    expect((await empty.client.boot()).source).toBe('new');
    expect(server.doc('finance', 'shared')).toBeUndefined();
  });

  it("a person's new document starts from emptyDoc and is created on the server", async () => {
    const d = device('joyce', { app: 'goals', kind: 'person', emptyDoc: ver([]) });
    const result = await d.client.boot();
    expect(result).toMatchObject({ source: 'new', scope: 'joyce' });
    d.start();
    await d.timers.tick(2);
    expect(server.doc('goals', 'joyce')).toMatchObject({ rev: 1, updatedBy: 'joyce' });
    expect(itemIds(server.doc('goals', 'joyce')?.data)).toEqual([]);
  });

  it("does not carry one person's cache into another person's empty document", async () => {
    const d = device('joyce', { app: 'fitness', kind: 'person' });
    d.storage.setItem(KEY, JSON.stringify({ state: { items: [{ id: 'vadyms-food' }] }, version: 1 }));
    d.storage.setItem('orbit-sync:fitness', JSON.stringify({ scope: 'vadym', rev: 4, dirty: false }));
    await d.client.boot();
    d.start();
    expect(d.ids()).toEqual([]);
  });

  it('offline at boot: keeps the local copy and reports offline', async () => {
    server.offline = true;
    const d = device();
    d.storage.setItem(KEY, JSON.stringify({ state: { items: [{ id: 'cached' }] }, version: 1 }));
    expect((await d.client.boot()).source).toBe('offline');
    d.start();
    expect(d.ids()).toEqual(['cached']);
    expect(d.client.getStatus().state).toBe('offline');
  });
});

describe('saving', () => {
  it('debounces local changes into one save', async () => {
    server.seed('finance', 'shared', ver([]));
    const d = device();
    await d.client.boot();
    d.start();
    d.add('a');
    d.add('b');
    expect(server.requests.filter((r) => r.method === 'PUT')).toHaveLength(0);
    await d.timers.tick();
    expect(server.requests.filter((r) => r.method === 'PUT')).toHaveLength(1);
    expect(itemIds(server.doc('finance', 'shared')?.data)).toEqual(['a', 'b']);
    expect(d.client.getStatus().state).toBe('synced');
  });

  it('on a conflict merges with what the other person saved, then saves the merge', async () => {
    server.seed('finance', 'shared', ver([{ id: 'a' }]));
    const d = device();
    await d.client.boot();
    d.start();
    d.add('mine');
    server.beforePut = () => server.seed('finance', 'shared', ver([{ id: 'a' }, { id: 'theirs' }]), 'joyce');
    await d.timers.tick();
    expect(itemIds(server.doc('finance', 'shared')?.data).sort()).toEqual(['a', 'mine', 'theirs']);
    expect(d.ids().sort()).toEqual(['a', 'mine', 'theirs']);
  });

  it('a deletion on one side and an addition on the other both survive', async () => {
    server.seed('finance', 'shared', ver([{ id: 'a' }, { id: 'b' }]));
    const d = device();
    await d.client.boot();
    d.start();
    d.remove('a');
    server.beforePut = () => server.seed('finance', 'shared', ver([{ id: 'a' }, { id: 'b' }, { id: 'c' }]), 'joyce');
    await d.timers.tick();
    expect(itemIds(server.doc('finance', 'shared')?.data)).toEqual(['b', 'c']);
  });

  it('stops and reports when the server refuses a save that drops most of a list', async () => {
    server.seed('finance', 'shared', ver([]));
    const d = device();
    await d.client.boot();
    d.start();
    const realFetch = server.fetchFor('vadym');
    let forced = false;
    const shrinkFetch: typeof fetch = async (input, init) => {
      const body = init?.body ? JSON.parse(String(init.body)) : {};
      if (init?.method === 'PUT' && !body.force) {
        return new Response(JSON.stringify({ error: 'shrunk', shrink: { key: 'test-items.state.items', before: 40, after: 1 }, rev: 1 }), { status: 409 });
      }
      if (init?.method === 'PUT') forced = true;
      return realFetch(input, init);
    };
    const blocked = createSyncClient({ app: 'finance', kind: 'shared', keys: [KEY], storage: d.storage, fetchImpl: shrinkFetch, setTimer: d.timers.set, clearTimer: d.timers.clear });
    await blocked.boot();
    const store = makeListStore(d.storage, KEY);
    blocked.attach([store]);
    store.setState({ items: [{ id: 'x' }] });
    await d.timers.tick();
    expect(blocked.getStatus()).toMatchObject({ state: 'blocked', blocked: { before: 40, after: 1 } });
    await blocked.forceSave();
    expect(forced).toBe(true);
    expect(blocked.getStatus().state).toBe('synced');
  });

  it('keeps changes made offline and sends them when the server is back', async () => {
    server.seed('finance', 'shared', ver([{ id: 'a' }]));
    const d = device();
    await d.client.boot();
    d.start();
    server.offline = true;
    d.add('offline-1');
    await d.timers.tick();
    expect(d.client.getStatus().state).toBe('offline');
    server.seed('finance', 'shared', ver([{ id: 'a' }, { id: 'joyce-1' }]), 'joyce');
    server.offline = false;
    await d.timers.tick(4);
    expect(itemIds(server.doc('finance', 'shared')?.data).sort()).toEqual(['a', 'joyce-1', 'offline-1']);
    expect(d.client.getStatus().state).toBe('synced');
  });

  it('a reload with unsaved changes merges them against the version they were based on', async () => {
    server.seed('finance', 'shared', ver([{ id: 'a' }, { id: 'b' }]));
    const d = device();
    await d.client.boot();
    d.start();
    server.offline = true;
    d.remove('b');
    d.add('unsaved');
    await d.timers.tick();
    // Meanwhile Joyce adds one; then this tab reloads with the server back.
    server.offline = false;
    server.seed('finance', 'shared', ver([{ id: 'a' }, { id: 'b' }, { id: 'joyce' }]), 'joyce');
    const fresh = createSyncClient({ app: 'finance', kind: 'shared', keys: [KEY], storage: d.storage, fetchImpl: server.fetchFor('vadym'), setTimer: d.timers.set, clearTimer: d.timers.clear });
    expect((await fresh.boot()).source).toBe('server');
    const store = makeListStore(d.storage, KEY);
    fresh.attach([store]);
    // b stays deleted, my unsaved item and Joyce's both survive.
    expect(store.getState().items.map((i) => i.id).sort()).toEqual(['a', 'joyce', 'unsaved']);
    await d.timers.tick(2);
    expect(itemIds(server.doc('finance', 'shared')?.data).sort()).toEqual(['a', 'joyce', 'unsaved']);
  });
});

describe('receiving', () => {
  it("polling shows the other person's changes", async () => {
    server.seed('finance', 'shared', ver([{ id: 'a' }]));
    const d = device();
    await d.client.boot();
    d.start();
    server.seed('finance', 'shared', ver([{ id: 'a' }, { id: 'from-joyce' }]), 'joyce');
    await d.client.poll();
    expect(d.ids()).toEqual(['a', 'from-joyce']);
    expect(d.client.getStatus().updatedBy).toBe('joyce');
    // Applying a remote change is not a local change: nothing is sent back.
    await d.timers.tick();
    expect(server.requests.filter((r) => r.method === 'PUT')).toHaveLength(0);
  });

  it('polling while I have unsaved edits merges instead of overwriting them', async () => {
    server.seed('finance', 'shared', ver([{ id: 'a' }]));
    const d = device();
    await d.client.boot();
    d.start();
    d.edit('a', { amount: 10 });
    server.seed('finance', 'shared', ver([{ id: 'a' }, { id: 'j' }]), 'joyce');
    await d.client.poll();
    expect(d.store.getState().items).toEqual([{ id: 'a', amount: 10 }, { id: 'j' }]);
    await d.timers.tick(2);
    expect((server.doc('finance', 'shared')?.data[KEY] as { state: { items: unknown[] } }).state.items).toEqual([{ id: 'a', amount: 10 }, { id: 'j' }]);
  });
});

describe('two people at once', () => {
  it('interleaved edits on two devices converge to the same state', async () => {
    server.seed('finance', 'shared', ver([{ id: 'seed' }]));
    const v = device('vadym');
    const j = device('joyce');
    await v.client.boot();
    await j.client.boot();
    v.start();
    j.start();

    v.add('v1');
    j.add('j1');
    await v.timers.tick();
    await j.timers.tick(); // conflict → merge → save
    j.edit('seed', { note: 'joyce' });
    v.remove('v1');
    v.add('v2');
    await j.timers.tick();
    await v.timers.tick(); // conflict again
    await v.client.poll();
    await j.client.poll();
    await v.timers.tick(2);
    await j.timers.tick(2);
    await v.client.poll();
    await j.client.poll();

    const serverItems = (server.doc('finance', 'shared')?.data[KEY] as { state: { items: unknown[] } }).state.items;
    expect(v.store.getState().items).toEqual(serverItems);
    expect(j.store.getState().items).toEqual(serverItems);
    expect((serverItems as { id: string }[]).map((i) => i.id).sort()).toEqual(['j1', 'seed', 'v2']);
    expect(serverItems).toContainEqual({ id: 'seed', note: 'joyce' });
  });
});

describe('per-person documents and the view-only switch', () => {
  it('opens my own document by default', async () => {
    server.seed('fitness', 'joyce', ver([{ id: 'j-food' }]), 'joyce');
    server.seed('fitness', 'vadym', ver([{ id: 'v-food' }]));
    const j = device('joyce', { app: 'fitness', kind: 'person' });
    expect(await j.client.boot()).toMatchObject({ scope: 'joyce', readOnly: false });
    j.start();
    expect(j.ids()).toEqual(['j-food']);
  });

  it("viewing the other person's data is read-only: nothing is ever saved", async () => {
    server.seed('fitness', 'vadym', ver([{ id: 'v-food' }]));
    const j = device('joyce', { app: 'fitness', kind: 'person', viewScope: 'vadym' });
    expect(await j.client.boot()).toMatchObject({ scope: 'vadym', readOnly: true });
    j.start();
    expect(j.ids()).toEqual(['v-food']);
    expect(j.client.getStatus().state).toBe('readonly');
    j.add('sneaky');
    await j.timers.tick(3);
    await j.client.flush();
    expect(server.requests.filter((r) => r.method === 'PUT')).toHaveLength(0);
    // ...and it follows the owner's changes.
    server.seed('fitness', 'vadym', ver([{ id: 'v-food' }, { id: 'v-lunch' }]));
    await j.client.poll();
    expect(j.ids()).toEqual(['v-food', 'v-lunch']);
  });

  it('viewing someone with no data yet shows an empty view and creates nothing', async () => {
    const v = device('vadym', { app: 'fitness', kind: 'person', viewScope: 'joyce' });
    await v.client.boot();
    v.start();
    await v.timers.tick(2);
    expect(v.ids()).toEqual([]);
    expect(server.doc('fitness', 'joyce')).toBeUndefined();
  });

  it("switching back while offline: the other person's data left in this browser stays read-only", async () => {
    server.seed('fitness', 'vadym', ver([{ id: 'v-food' }]));
    server.seed('fitness', 'joyce', ver([{ id: 'j-food' }]), 'joyce');
    // Joyce views Vadym's data: his document lands in her browser storage...
    const viewing = device('joyce', { app: 'fitness', kind: 'person', viewScope: 'vadym' });
    await viewing.client.boot();
    // ...then switches back to her own data while the server is unreachable.
    server.offline = true;
    const back = createSyncClient({ app: 'fitness', kind: 'person', keys: [KEY], storage: viewing.storage, fetchImpl: server.fetchFor('joyce') });
    expect(await back.boot()).toMatchObject({ source: 'offline', scope: 'vadym', readOnly: true });
    const store = makeListStore(viewing.storage, KEY);
    back.attach([store]);
    store.setState((st) => ({ items: [...st.items, { id: 'typed-offline' }] }));
    server.offline = false;
    await back.poll();
    await back.flush();
    // Nothing was written to Vadym's document, and nothing of his reached Joyce's.
    expect(itemIds(server.doc('fitness', 'vadym')?.data)).toEqual(['v-food']);
    expect(itemIds(server.doc('fitness', 'joyce')?.data)).toEqual(['j-food']);
  });

  it('offline with my own data from last time: editable as usual', async () => {
    server.seed('fitness', 'joyce', ver([{ id: 'j-food' }]), 'joyce');
    const j = device('joyce', { app: 'fitness', kind: 'person' });
    await j.client.boot();
    server.offline = true;
    const again = createSyncClient({ app: 'fitness', kind: 'person', keys: [KEY], storage: j.storage, fetchImpl: server.fetchFor('joyce') });
    expect(await again.boot()).toMatchObject({ source: 'offline', scope: 'joyce', readOnly: false });
  });

  it('viewScope equal to me is just my own document', async () => {
    const v = device('vadym', { app: 'fitness', kind: 'person', viewScope: 'vadym' });
    expect(await v.client.boot()).toMatchObject({ scope: 'vadym', readOnly: false });
  });
});

describe('flush', () => {
  it('saves pending changes immediately', async () => {
    server.seed('finance', 'shared', ver([]));
    const d = device();
    await d.client.boot();
    d.start();
    d.add('now');
    await d.client.flush();
    await settle();
    expect(itemIds(server.doc('finance', 'shared')?.data)).toEqual(['now']);
  });
});

describe('a quick start', () => {
  it('asks for the shared document together with /me, once', async () => {
    server.seed('finance', 'shared', ver([{ id: 'a' }]));
    const d = device();
    const booting = d.client.boot();
    expect(server.requests.map((r) => r.path).sort()).toEqual(['/__sync/docs/finance/shared', '/__sync/me']);
    await booting;
    expect(server.requests).toHaveLength(2);
  });

  it("a person's own document: guessed from who was here last, and never kept when the guess is wrong", async () => {
    const mine = { app: 'fitness', kind: 'person' } as const;
    server.seed('fitness', 'vadym', ver([{ id: 'vadyms' }]), 'vadym');
    server.seed('fitness', 'joyce', ver([{ id: 'joyces' }]), 'joyce');
    const d = device('joyce', mine);
    d.storage.setItem('orbit-sync:fitness:me', 'vadym'); // he used this browser before her
    expect(await d.client.boot()).toMatchObject({ source: 'server', scope: 'joyce', readOnly: false });
    d.start();
    expect(d.ids()).toEqual(['joyces']);

    const again = device('joyce', mine);
    again.storage.setItem('orbit-sync:fitness:me', 'joyce');
    server.requests = [];
    await again.client.boot();
    expect(server.requests).toHaveLength(2);
  });

  it('polls every minute while parked in the hub, every 10 s once shown', async () => {
    server.seed('finance', 'shared', ver([{ id: 'a' }]));
    const delays: number[] = [];
    let parked = true;
    const timers = new ManualTimers();
    const d = device('vadym', {
      isParked: () => parked,
      setTimer: (fn, ms) => (delays.push(ms), timers.set(fn)),
      clearTimer: timers.clear,
    });
    await d.client.boot();
    d.start();
    expect(delays).toEqual([60_000]);
    parked = false;
    await timers.tick(1);
    expect(delays.at(-1)).toBe(10_000);
  });
});
