import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import request from 'supertest';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const { createApp, configFromEnv, findShrink } = require('../server.js');
const { parsePeople, findPerson } = require('../people.js');
const { createDocStore } = require('../docStore.js');

const PEOPLE = 'vadym|Vadym Polianskyi|vadym,vadym@example.com;joyce|Joyce Example|joyce@example.com';

let dataDir;
let app;

function build(overrides = {}) {
  return createApp({ dataDir, people: parsePeople(PEOPLE), ...overrides });
}
const as = (req, login) => req.set('Remote-User', login);

beforeEach(() => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'orbit-sync-'));
  app = build();
});
afterEach(() => {
  fs.rmSync(dataDir, { recursive: true, force: true });
});

describe('people', () => {
  it('parses ids, names and logins, adding the id as a login', () => {
    const people = parsePeople(PEOPLE);
    expect(people.map((p) => p.id)).toEqual(['vadym', 'joyce']);
    expect(people[1]).toEqual({ id: 'joyce', name: 'Joyce Example', logins: ['joyce@example.com', 'joyce'] });
  });

  it('matches logins case-insensitively, by username or by email', () => {
    const people = parsePeople(PEOPLE);
    expect(findPerson(people, 'VADYM')?.id).toBe('vadym');
    expect(findPerson(people, '', 'Joyce@Example.com')?.id).toBe('joyce');
    expect(findPerson(people, 'someone-else', 'x@y.z')).toBeNull();
  });

  it('refuses a login shared by two people, duplicate ids and bad ids', () => {
    expect(() => parsePeople('a|A|same@x.com;b|B|same@x.com')).toThrow(/both/);
    expect(() => parsePeople('a|A|;a|A2|')).toThrow(/twice/);
    expect(() => parsePeople('Bad Id|X|')).toThrow(/bad person id/);
    expect(() => parsePeople('a||')).toThrow(/no name/);
  });

  it('has a working default for local development', () => {
    const config = configFromEnv({});
    expect(config.people.map((p) => p.id)).toEqual(['vadym', 'joyce']);
    expect(config.devUser).toBeNull();
  });
});

describe('identity', () => {
  it('GET /me answers who is asking and lists the household', async () => {
    const res = await as(request(app).get('/__sync/me'), 'joyce@example.com');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      id: 'joyce',
      name: 'Joyce Example',
      lang: 'en',
      people: [
        { id: 'vadym', name: 'Vadym Polianskyi' },
        { id: 'joyce', name: 'Joyce Example' },
      ],
    });
  });

  it('recognises a Google sign-in by Remote-Email when Remote-User is something else', async () => {
    const res = await request(app).get('/__sync/me').set('Remote-User', 'joyce_p').set('Remote-Email', 'joyce@example.com');
    expect(res.body.id).toBe('joyce');
  });

  it('refuses requests without a known person', async () => {
    expect((await request(app).get('/__sync/me')).status).toBe(403);
    expect((await as(request(app).get('/__sync/me'), 'stranger@gmail.com')).status).toBe(403);
  });

  it('ignores identity headers from an address that is not the trusted proxy', async () => {
    app = build({ trustedProxies: ['172.30.0.10'] });
    const res = await as(request(app).get('/__sync/me'), 'vadym');
    expect(res.status).toBe(403);
  });

  it('in dev, a local request without headers is DEV_USER, and X-Orbit-Dev-User switches person', async () => {
    app = build({ devUser: 'vadym' });
    expect((await request(app).get('/__sync/me')).body.id).toBe('vadym');
    expect((await request(app).get('/__sync/me').set('X-Orbit-Dev-User', 'joyce')).body.id).toBe('joyce');
    // An unknown dev user falls back to DEV_USER instead of granting anything new.
    expect((await request(app).get('/__sync/me').set('X-Orbit-Dev-User', 'mallory')).body.id).toBe('vadym');
  });

  it('without DEV_USER the dev header does nothing', async () => {
    expect((await request(app).get('/__sync/me').set('X-Orbit-Dev-User', 'joyce')).status).toBe(403);
  });

  it('refuses to start with a DEV_USER who is not in the household', () => {
    expect(() => build({ devUser: 'mallory' })).toThrow(/DEV_USER/);
  });
});

describe('language', () => {
  const WITH_LANGS = 'vadym|Vadym Polianskyi|vadym|en;joyce|Joyce Example|joyce@example.com|pt';

  it('reads an optional default language per person, and refuses an unknown one', () => {
    const people = parsePeople(WITH_LANGS);
    expect(people.map((p) => p.lang)).toEqual(['en', 'pt']);
    expect(() => parsePeople('vadym|Vadym|vadym|fr')).toThrow(/language/);
    expect(configFromEnv({}).people.map((p) => p.lang)).toEqual(['en', 'pt']);
  });

  it('GET /me starts each person in their default language, English when none is set', async () => {
    const withLangs = build({ people: parsePeople(WITH_LANGS) });
    expect((await as(request(withLangs).get('/__sync/me'), 'vadym')).body.lang).toBe('en');
    expect((await as(request(withLangs).get('/__sync/me'), 'joyce@example.com')).body.lang).toBe('pt');
    expect((await as(request(app).get('/__sync/me'), 'joyce@example.com')).body.lang).toBe('en');
  });

  it('PUT /prefs saves only the asker\'s own language, and it survives a restart', async () => {
    const withLangs = build({ people: parsePeople(WITH_LANGS) });
    const res = await as(request(withLangs).put('/__sync/prefs'), 'vadym').send({ lang: 'pt' });
    expect(res.status).toBe(200);
    expect((await as(request(withLangs).get('/__sync/me'), 'vadym')).body.lang).toBe('pt');
    expect((await as(request(withLangs).get('/__sync/me'), 'joyce@example.com')).body.lang).toBe('pt');
    const restarted = build({ people: parsePeople(WITH_LANGS) });
    expect((await as(request(restarted).get('/__sync/me'), 'vadym')).body.lang).toBe('pt');
    await as(request(restarted).put('/__sync/prefs'), 'vadym').send({ lang: 'en' });
    expect((await as(request(restarted).get('/__sync/me'), 'vadym')).body.lang).toBe('en');
  });

  it('refuses an unknown language and an unknown person', async () => {
    expect((await as(request(app).put('/__sync/prefs'), 'vadym').send({ lang: 'fr' })).status).toBe(400);
    expect((await request(app).put('/__sync/prefs').send({ lang: 'pt' })).status).toBe(403);
  });
});

describe('documents', () => {
  const put = (url, login, body) => as(request(app).put(url), login).send(body);
  const get = (url, login) => as(request(app).get(url), login);

  it('404s a document that does not exist yet, with rev 0', async () => {
    const res = await get('/__sync/docs/finance/shared', 'vadym');
    expect(res.status).toBe(404);
    expect(res.body.rev).toBe(0);
  });

  it('creates, reads and updates a shared document, recording who saved it', async () => {
    let res = await put('/__sync/docs/finance/shared', 'vadym', { baseRev: 0, data: { entries: [{ id: 'a' }] } });
    expect(res.status).toBe(200);
    expect(res.body.rev).toBe(1);

    res = await put('/__sync/docs/finance/shared', 'joyce', { baseRev: 1, data: { entries: [{ id: 'a' }, { id: 'b' }] } });
    expect(res.body).toMatchObject({ rev: 2, updatedBy: 'joyce' });

    res = await get('/__sync/docs/finance/shared', 'vadym');
    expect(res.body).toMatchObject({ rev: 2, updatedBy: 'joyce', data: { entries: [{ id: 'a' }, { id: 'b' }] } });
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('answers "unchanged" to a poll that already has the latest rev', async () => {
    await put('/__sync/docs/investment/shared', 'vadym', { baseRev: 0, data: { transactions: [] } });
    expect((await get('/__sync/docs/investment/shared?since=1', 'joyce')).body).toEqual({ rev: 1, unchanged: true });
    expect((await get('/__sync/docs/investment/shared?since=0', 'joyce')).body.data).toEqual({ transactions: [] });
  });

  it('409s a stale save and returns the current document so the client can merge', async () => {
    await put('/__sync/docs/finance/shared', 'vadym', { baseRev: 0, data: { entries: [{ id: 'a' }] } });
    await put('/__sync/docs/finance/shared', 'joyce', { baseRev: 1, data: { entries: [{ id: 'a' }, { id: 'j' }] } });
    const res = await put('/__sync/docs/finance/shared', 'vadym', { baseRev: 1, data: { entries: [{ id: 'a' }, { id: 'v' }] } });
    expect(res.status).toBe(409);
    expect(res.body).toMatchObject({ error: 'stale', rev: 2, updatedBy: 'joyce', data: { entries: [{ id: 'a' }, { id: 'j' }] } });
    // Nothing was overwritten.
    expect((await get('/__sync/docs/finance/shared', 'vadym')).body.data.entries).toHaveLength(2);
  });

  it('409s creating a document someone else created first', async () => {
    await put('/__sync/docs/goals/joyce', 'joyce', { baseRev: 0, data: { goals: [] } });
    const res = await put('/__sync/docs/goals/joyce', 'joyce', { baseRev: 0, data: { goals: [{ id: 'x' }] } });
    expect(res.status).toBe(409);
    expect(res.body.rev).toBe(1);
  });

  it('validates the body', async () => {
    expect((await put('/__sync/docs/finance/shared', 'vadym', { baseRev: 0, data: [1] })).status).toBe(400);
    expect((await put('/__sync/docs/finance/shared', 'vadym', { baseRev: 0 })).status).toBe(400);
    expect((await put('/__sync/docs/finance/shared', 'vadym', { baseRev: -1, data: {} })).status).toBe(400);
    expect((await put('/__sync/docs/finance/shared', 'vadym', { baseRev: '0', data: {} })).status).toBe(400);
  });

  it('404s unknown apps, a per-person scope on a shared app and unknown people', async () => {
    expect((await get('/__sync/docs/photos/shared', 'vadym')).status).toBe(404);
    expect((await get('/__sync/docs/finance/vadym', 'vadym')).status).toBe(404);
    expect((await get('/__sync/docs/fitness/shared', 'vadym')).status).toBe(404);
    expect((await get('/__sync/docs/fitness/mallory', 'vadym')).status).toBe(404);
  });

  it('rejects path tricks in the document name', async () => {
    expect((await get('/__sync/docs/finance/..%2F..%2Fetc', 'vadym')).status).toBe(404);
    expect((await get('/__sync/docs/..%2Fdocs/shared', 'vadym')).status).toBe(404);
  });
});

describe('per-person documents', () => {
  const put = (url, login, body) => as(request(app).put(url), login).send(body);
  const get = (url, login) => as(request(app).get(url), login);

  it('each person writes only their own fitness, and can read the other one (view-only switch)', async () => {
    expect((await put('/__sync/docs/fitness/vadym', 'vadym', { baseRev: 0, data: { foodEntries: [{ id: 'v1' }] } })).status).toBe(200);
    expect((await put('/__sync/docs/fitness/joyce', 'joyce', { baseRev: 0, data: { foodEntries: [{ id: 'j1' }] } })).status).toBe(200);

    expect((await put('/__sync/docs/fitness/vadym', 'joyce', { baseRev: 1, data: { foodEntries: [] } })).status).toBe(403);
    expect((await put('/__sync/docs/fitness/joyce', 'vadym', { baseRev: 1, data: { foodEntries: [] } })).status).toBe(403);

    expect((await get('/__sync/docs/fitness/vadym', 'joyce')).body.data.foodEntries).toEqual([{ id: 'v1' }]);
    expect((await get('/__sync/docs/fitness/joyce', 'vadym')).body.data.foodEntries).toEqual([{ id: 'j1' }]);
  });

  it("goals stay private: nobody reads or writes the other person's", async () => {
    await put('/__sync/docs/goals/vadym', 'vadym', { baseRev: 0, data: { goals: [{ id: 'g' }] } });
    expect((await get('/__sync/docs/goals/vadym', 'joyce')).status).toBe(403);
    expect((await put('/__sync/docs/goals/vadym', 'joyce', { baseRev: 1, data: { goals: [] } })).status).toBe(403);
    expect((await get('/__sync/docs/goals/joyce', 'joyce')).status).toBe(404);
  });
});

describe('shrink guard', () => {
  const many = (n) => Array.from({ length: n }, (_, i) => ({ id: `e${i}` }));
  const put = (body) => as(request(app).put('/__sync/docs/finance/shared'), 'vadym').send(body);

  it('refuses a save that loses more than half of a big list, and accepts it with force', async () => {
    await put({ baseRev: 0, data: { entries: many(40) } });
    let res = await put({ baseRev: 1, data: { entries: many(20) } });
    expect(res.status).toBe(409);
    expect(res.body).toMatchObject({ error: 'shrunk', shrink: { key: 'entries', before: 40, after: 20 } });

    res = await put({ baseRev: 1, data: { entries: many(20) }, force: true });
    expect(res.status).toBe(200);
  });

  it('treats a missing list as empty', async () => {
    await put({ baseRev: 0, data: { entries: many(30) } });
    expect((await put({ baseRev: 1, data: {} })).body.error).toBe('shrunk');
  });

  it("sees a shrink inside a store's persisted state", async () => {
    const doc = (n) => ({ 'finance-entries': { state: { entries: many(n), monthConfigs: [] }, version: 2 } });
    await put({ baseRev: 0, data: doc(50) });
    const res = await put({ baseRev: 1, data: doc(3) });
    expect(res.status).toBe(409);
    expect(res.body.shrink).toEqual({ key: 'finance-entries.state.entries', before: 50, after: 3 });
    // A whole store key disappearing counts too.
    expect(findShrink(doc(50), {})).toEqual({ key: 'finance-entries.state.entries', before: 50, after: 0 });
  });

  it('lets small lists and moderate deletions through', () => {
    expect(findShrink({ entries: many(19) }, { entries: [] })).toBeNull();
    expect(findShrink({ entries: many(40) }, { entries: many(21) })).toBeNull();
    expect(findShrink(null, { entries: [] })).toBeNull();
  });
});

describe('storage', () => {
  it('keeps only the newest revisions in history', async () => {
    app = build({ historyKeep: 3 });
    for (let rev = 0; rev < 5; rev++) {
      await as(request(app).put('/__sync/docs/goals/vadym'), 'vadym').send({ baseRev: rev, data: { n: rev } });
    }
    const store = createDocStore(dataDir);
    expect(store.history('goals', 'vadym')).toEqual([3, 4, 5]);
    const oldest = JSON.parse(fs.readFileSync(path.join(dataDir, 'history/goals/vadym/00000003.json'), 'utf8'));
    expect(oldest).toMatchObject({ rev: 3, data: { n: 2 } });
  });

  it('a crash mid-write leaves the previous document intact', () => {
    const store = createDocStore(dataDir);
    store.write('finance', 'shared', { entries: [{ id: 'safe' }] }, 'vadym');
    const realWrite = fs.writeFileSync;
    fs.writeFileSync = (file, ...args) => {
      if (String(file).endsWith('.tmp')) {
        realWrite(file, '{"half":');
        throw new Error('disk full');
      }
      return realWrite(file, ...args);
    };
    try {
      expect(() => store.write('finance', 'shared', { entries: [] }, 'vadym')).toThrow('disk full');
    } finally {
      fs.writeFileSync = realWrite;
    }
    expect(store.read('finance', 'shared')).toMatchObject({ rev: 1, data: { entries: [{ id: 'safe' }] } });
  });

  it('refuses unsafe document names at the storage layer too', () => {
    const store = createDocStore(dataDir);
    expect(() => store.read('../x', 'shared')).toThrow(/unsafe/);
    expect(() => store.write('finance', 'a/b', {}, 'vadym')).toThrow(/unsafe/);
  });

  it('serves a kept older revision, with the same read permissions', async () => {
    const put = (rev, n) => as(request(app).put('/__sync/docs/goals/vadym'), 'vadym').send({ baseRev: rev, data: { n } });
    await put(0, 'first');
    await put(1, 'second');
    const old = await as(request(app).get('/__sync/docs/goals/vadym/rev/1'), 'vadym');
    expect(old.body).toMatchObject({ rev: 1, data: { n: 'first' } });
    expect((await as(request(app).get('/__sync/docs/goals/vadym/rev/9'), 'vadym')).status).toBe(404);
    expect((await as(request(app).get('/__sync/docs/goals/vadym/rev/abc'), 'vadym')).status).toBe(404);
    expect((await as(request(app).get('/__sync/docs/goals/vadym/rev/1'), 'joyce')).status).toBe(403);
  });

  it('health check needs no identity', async () => {
    expect((await request(app).get('/health')).body).toEqual({ ok: true });
  });
});
