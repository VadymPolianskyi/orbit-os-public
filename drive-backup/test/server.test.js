// The whole service against a pretend Google and the real rclone and tar.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFileSync } from 'child_process';
import request from 'supertest';
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const { createApp } = require('../server.js');
const { startFakeGoogle } = require('./fakeGoogle.js');
const { nameFor } = require('../retention.js');
const { parsePeople } = require('../people.js');

const ORIGIN = 'https://orbit.test';
const people = parsePeople('vadym|Vadym Example|vadym;joyce|Joyce Example|joyce');
let dir, google, app, clock;

const build = (over = {}) =>
  createApp({
    stateDir: path.join(dir, 'state'),
    sourceDir: path.join(dir, 'source'),
    workDir: path.join(dir, 'work'),
    people,
    publicUrl: ORIGIN,
    now: () => clock,
    log: { error: () => {} },
    ...google.options,
    ...over,
  });
const get = (url, who = 'vadym') => request(app).get(`/__drive${url}`).set('Remote-User', who);
const send = (method, url, body = {}) => request(app)[method](`/__drive${url}`).set('Remote-User', 'vadym').set('Origin', ORIGIN).send(body);
const post = (url, body) => send('post', url, body);

/** What the browser does: ask for the address, "click" on the pretend Google, come back. */
async function signIn({ pick, choose = 'Allow' } = {}) {
  const { body } = await post('/connect', { pick });
  const page = await (await fetch(body.url)).text();
  const href = [...page.matchAll(/<a href="([^"]+)">([^<]+)</g)].find((m) => m[2].includes(choose))[1];
  const back = new URL(href);
  expect(back.origin + back.pathname).toBe(`${ORIGIN}/__drive/callback`);
  const res = await get(`/callback${back.search}`);
  return new URL(res.headers.location).searchParams.get('drive');
}
async function finish() {
  for (let i = 0; i < 400; i++) {
    const { body } = await get('/status');
    if (!body.job) return body;
    await new Promise((r) => setTimeout(r, 25));
  }
  throw new Error('the job never ended');
}
const run = async () => {
  expect((await post('/run')).status).toBe(202);
  return finish();
};
const write = (file, text) => {
  fs.mkdirSync(path.dirname(path.join(dir, 'source', file)), { recursive: true });
  fs.writeFileSync(path.join(dir, 'source', file), text);
};
const inDrive = () => fs.readdirSync(google.dirOf(app.locals.store.get().folder.id)).sort();

beforeEach(async () => {
  execFileSync('rclone', ['version']); // needed: brew install rclone
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'orbit-drive-'));
  clock = Date.parse('2026-12-30T12:00:00Z');
  write('sync/docs/finance/shared.json', '{"SECRET-FINANCE":1}');
  write('saude/data.json', '{"SECRET-HEALTH":1}');
  write('events/image-cache/a.png', 'png');
  write('backups/finance/old.json', '{}');
  write('caddy/data/private.key', 'TLS-KEY');
  write('drive-backup/state.json', 'THE-BACKUP-KEY');
  google = await startFakeGoogle({ dir: path.join(dir, 'drive') });
  app = build();
});
afterEach(() => {
  google.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

describe('who gets in', () => {
  it('only the owner, only through the proxy, and changes only from the hub', async () => {
    expect((await get('/status')).status).toBe(200);
    expect((await get('/status', 'joyce')).status).toBe(403);
    expect((await get('/status', 'stranger')).status).toBe(403);
    expect((await request(app).get('/__drive/status')).status).toBe(403);
    for (const origin of ['https://events.orbit.test', 'null', undefined]) {
      const r = request(app).post('/__drive/key').set('Remote-User', 'vadym');
      expect((await (origin ? r.set('Origin', origin) : r).send({})).body.error).toBe('BAD_ORIGIN');
    }
    app = build({ trustedProxies: ['172.30.0.10'] });
    expect((await get('/status')).status).toBe(403);
  });
  it('the status never carries the connection or the key', async () => {
    await signIn();
    const s = app.locals.store.get();
    const text = (await get('/status')).text;
    for (const secret of [s.tokens.refreshToken, s.key.password, s.key.salt, 'test-secret']) expect(text).not.toContain(secret);
    expect(fs.statSync(path.join(dir, 'state/state.json')).mode & 0o777).toBe(0o600);
  });
});

describe('connecting', () => {
  it('asks only for the files Orbit creates, makes a folder and schedules the first run', async () => {
    expect(await signIn()).toBe('CONNECTED');
    expect(google.state.lastAuth).toMatchObject({ scope: 'https://www.googleapis.com/auth/drive.file', access_type: 'offline' });
    const { body } = await get('/status');
    expect(body).toMatchObject({ connected: true, hasKey: true, keySaved: false, account: { email: 'owner@example.com' }, folder: { name: 'Orbit backups' } });
    expect(new Date(body.nextAt).toISOString()).toBe('2026-12-31T07:15:00.000Z');
  });
  it('refuses a callback nobody here asked for, a used one, and a late one', async () => {
    expect((await get('/callback?code=stolen&state=guess')).headers.location).toBe(`${ORIGIN}/settings?drive=EXPIRED`);
    const { body } = await post('/connect');
    const state = new URL(body.url).searchParams.get('state');
    clock += 16 * 60000;
    expect((await get(`/callback?code=x&state=${state}`)).headers.location).toContain('EXPIRED');
    expect(app.locals.store.get().tokens).toBeNull();
  });
  it('says so when the person refuses, or unticks the permission', async () => {
    expect(await signIn({ choose: 'Deny' })).toBe('DENIED');
    google.state.scope = 'openid';
    expect(await signIn()).toBe('NO_PERMISSION');
    expect((await get('/status')).body.connected).toBe(false);
  });
  it('without a Google client it explains instead of failing', async () => {
    app = build({ clientId: '' });
    expect((await get('/status')).body.configured).toBe(false);
    expect((await post('/connect')).body.error).toBe('NOT_CONFIGURED');
  });
  it('reconnecting keeps the folder and the key; disconnecting revokes and keeps the key', async () => {
    await signIn();
    const before = app.locals.store.get();
    expect(await signIn()).toBe('CONNECTED');
    expect(app.locals.store.get()).toMatchObject({ key: before.key, folder: before.folder });
    const token = app.locals.store.get().tokens.refreshToken;
    expect((await post('/disconnect')).body).toMatchObject({ connected: false, hasKey: true, nextAt: null });
    expect(google.state.revoked.has(token)).toBe(true);
    await signIn();
    expect(app.locals.store.get().key).toEqual(before.key);
  });
});

describe('the folder', () => {
  it('an existing one, picked in Google’s window', async () => {
    await signIn();
    expect(await signIn({ pick: true, choose: 'Family' })).toBe('FOLDER');
    expect(google.state.lastAuth).toMatchObject({ trigger_onepick: 'true', allow_folder_selection: 'true' });
    expect((await get('/status')).body.folder.name).toBe('Family documents');
  });
  it('one Orbit can’t write to is refused, and the old one stays', async () => {
    await signIn();
    google.state.folders.get('family-docs').readOnly = true;
    expect(await signIn({ pick: true, choose: 'Family' })).toBe('CANNOT_WRITE');
    expect((await get('/status')).body.folder.name).toBe('Orbit backups');
  });
  it('a new one by name, then back to one from the list', async () => {
    await signIn();
    const first = app.locals.store.get().folder.id;
    expect((await post('/folder', { name: '  Safe place ' })).body.folder.name).toBe('Safe place');
    expect((await post('/folder', { name: '' })).body.error).toBe('BAD_NAME');
    expect((await get('/folders')).body.folders.map((f) => f.name)).toEqual(['Orbit backups', 'Safe place']);
    expect((await post('/folder', { id: first })).body.folder.name).toBe('Orbit backups');
  });
});

describe('a backup', () => {
  it('is encrypted, complete, checked, and leaves nothing behind on the server', async () => {
    await signIn();
    const { history } = await run();
    expect(history[0]).toMatchObject({ kind: 'backup', trigger: 'manual', status: 'ok', name: 'orbit-2026-12-30T120000Z.tar.gz', removed: 0 });
    expect(history[0].sha256).toBeUndefined();
    expect(inDrive()).toEqual(['orbit-2026-12-30T120000Z.tar.gz.bin']);
    const raw = fs.readFileSync(path.join(google.dirOf(app.locals.store.get().folder.id), inDrive()[0]));
    expect(raw.subarray(0, 7).toString()).toBe('RCLONE\0');
    expect(fs.readdirSync(path.join(dir, 'work'))).toEqual([]);
  });

  it('opens again with nothing but rclone and the two keys from the page (docs/DEPLOYMENT.md)', async () => {
    await signIn();
    await run();
    const key = (await post('/key')).body;
    const out = path.join(dir, 'restored');
    const obscure = (v) => execFileSync('rclone', ['obscure', v], { encoding: 'utf8' }).trim();
    execFileSync('rclone', ['copy', ':crypt:', out, '--crypt-remote', google.dirOf(app.locals.store.get().folder.id), '--crypt-filename-encryption', 'off', '--crypt-directory-name-encryption=false', '--crypt-password', obscure(key.password), '--crypt-password2', obscure(key.salt)]);
    execFileSync('tar', ['-xzf', path.join(out, 'orbit-2026-12-30T120000Z.tar.gz'), '-C', out]);
    expect(fs.readFileSync(path.join(out, 'saude/data.json'), 'utf8')).toContain('SECRET-HEALTH');
    expect(fs.existsSync(path.join(out, 'events/image-cache/a.png'))).toBe(true);
    // The key and the certificates never travel.
    expect(fs.existsSync(path.join(out, 'drive-backup'))).toBe(false);
    expect(fs.existsSync(path.join(out, 'caddy'))).toBe(false);
  });

  it('leaves out only what may be left out', async () => {
    await signIn();
    await send('put', '/settings', { exclude: ['events', 'saude'] });
    await run();
    const { name } = (await get('/backups')).body.backups[0];
    await post('/verify', { name });
    const s = await finish();
    expect(s.history[0]).toMatchObject({ kind: 'verify', status: 'ok', files: 3 }); // sync, saude, backups
    expect((await get('/backups')).body.backups[0].verified).toMatchObject({ files: 3 });
  });

  it('a damaged copy fails its test', async () => {
    await signIn();
    await run();
    const { name } = (await get('/backups')).body.backups[0];
    const file = path.join(google.dirOf(app.locals.store.get().folder.id), `${name}.bin`);
    const raw = fs.readFileSync(file);
    raw[raw.length - 20] ^= 1;
    fs.writeFileSync(file, raw);
    await post('/verify', { name });
    expect((await finish()).history[0]).toMatchObject({ kind: 'verify', status: 'failed' });
  });

  it('removes old copies after a good run only, and nobody else’s files', async () => {
    await signIn();
    await send('put', '/settings', { keepDays: 7, keepAtLeast: 1, keepMonthly: 0 });
    const folder = google.dirOf(app.locals.store.get().folder.id);
    const old = `${nameFor(new Date(clock - 20 * 86400000))}.bin`;
    fs.writeFileSync(path.join(folder, old), 'x'.repeat(100));
    fs.writeFileSync(path.join(folder, 'taxes.pdf'), 'mine');
    google.state.folders.get(app.locals.store.get().folder.id).trashed = true;
    expect((await run()).history[0]).toMatchObject({ status: 'failed', error: 'FOLDER_GONE' });
    expect(inDrive()).toContain(old);
    google.state.folders.get(app.locals.store.get().folder.id).trashed = false;
    expect((await run()).history[0]).toMatchObject({ status: 'ok', removed: 1 });
    expect(inDrive()).toEqual(['orbit-2026-12-30T120000Z.tar.gz.bin', 'taxes.pdf']);
  });

  it('a file it can’t read fails the run: a backup with holes would look fine', async () => {
    await signIn();
    fs.chmodSync(path.join(dir, 'source/saude/data.json'), 0);
    app = build({ tarBin: path.join(dir, 'tar') });
    fs.writeFileSync(path.join(dir, 'tar'), '#!/bin/sh\necho "cannot open" >&2\nexit 2\n', { mode: 0o755 });
    expect((await run()).history[0]).toMatchObject({ status: 'failed', error: 'PACK' });
    expect(inDrive()).toEqual([]);
  });

  it('one at a time, and it can be stopped', async () => {
    await signIn();
    app = build({ tarBin: path.join(dir, 'tar') });
    fs.writeFileSync(path.join(dir, 'tar'), '#!/bin/sh\nexec sleep 20\n', { mode: 0o755 });
    expect((await post('/run')).body.job).toMatchObject({ kind: 'backup' });
    expect((await post('/run')).body.error).toBe('BUSY');
    expect((await post('/folder', { name: 'x' })).body.error).toBe('BUSY');
    await post('/cancel');
    expect((await finish()).history[0].status).toBe('cancelled');
  });
});

describe('the schedule', () => {
  const tick = async () => {
    const started = app.locals.runner.tick();
    await started;
    return Boolean(started);
  };
  it('runs when due, once, and catches up after the server was off', async () => {
    await signIn();
    expect(await tick()).toBe(false);
    clock = Date.parse('2026-12-31T07:15:00Z');
    expect(await tick()).toBe(true);
    expect(await tick()).toBe(false);
    app = build(); // restarted
    clock = Date.parse('2027-01-03T20:00:00Z');
    expect(await tick()).toBe(true);
    expect(await tick()).toBe(false);
    expect((await get('/status')).body.history.map((h) => h.trigger)).toEqual(['schedule', 'schedule']);
  });
  it('an expired connection is reported and not retried; a new sign-in resumes', async () => {
    await signIn();
    google.forget();
    clock = Date.parse('2026-12-31T07:15:00Z');
    await tick();
    const s = (await get('/status')).body;
    expect(s.history[0]).toMatchObject({ status: 'failed', error: 'RECONNECT' });
    expect(s.retrying).toBe(false);
  });
  it('another failure is tried again a few times, then waits for the next regular run', async () => {
    await signIn();
    app = build({ rcloneBin: '/nonexistent/rclone' });
    clock = Date.parse('2026-12-31T07:15:00Z');
    await tick();
    for (const minutes of [10, 30, 120]) {
      const { nextAt } = (await get('/status')).body;
      expect(nextAt - clock).toBe(minutes * 60000);
      clock = nextAt;
      await tick();
    }
    expect(new Date((await get('/status')).body.nextAt).toISOString()).toBe('2027-01-01T07:15:00.000Z');
  });
  it('a new time counts from now', async () => {
    await signIn();
    const r = await send('put', '/settings', { mode: 'daily', at: '08:00', timeZone: 'America/Sao_Paulo' }); // it is 09:00 there
    expect(new Date(r.body.nextAt).toISOString()).toBe('2026-12-31T11:00:00.000Z');
    expect((await send('put', '/settings', { at: 'noon' })).body).toEqual({ error: 'BAD_SETTING', field: 'at' });
    expect((await send('put', '/settings', { mode: 'off' })).body.nextAt).toBeNull();
  });
});

it('unencrypted leftovers of a run that was cut off are removed at start', () => {
  fs.mkdirSync(path.join(dir, 'work'), { recursive: true });
  const left = nameFor(new Date(clock));
  for (const f of [left, `restore-${left}`, 'other.txt']) fs.writeFileSync(path.join(dir, 'work', f), 'x');
  build();
  expect(fs.readdirSync(path.join(dir, 'work'))).toEqual(['other.txt']);
});

it('an unreadable state file stops the service instead of making a new key', () => {
  fs.writeFileSync(path.join(dir, 'state/state.json'), '{broken');
  expect(() => build()).toThrow();
});
