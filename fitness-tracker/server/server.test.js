import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';

// server.js is CommonJS and reads its config (WEBHOOK_SECRET, DATA_FILE) once at
// load time, so each test loads a fresh copy through Node's own require.
const require = createRequire(import.meta.url);
const SERVER_PATH = require.resolve('./server.js');

const ALLOWED = 'http://localhost:5178';

let tmpDir;
let dataFile;

function loadApp({ secret = '' } = {}) {
  process.env.WEBHOOK_SECRET = secret; // '' (not unset) so a real server/.env can't leak in via dotenv
  process.env.DATA_FILE = dataFile;
  delete require.cache[SERVER_PATH];
  return require(SERVER_PATH);
}

const valid = { type: 'Running', date: '2026-08-12', durationSec: 1800, caloriesBurned: 320, externalId: 'hk-1' };

beforeEach(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fitness-server-'));
  dataFile = path.join(tmpDir, 'data.json');
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe('POST /api/workouts/webhook — validation', () => {
  it('accepts a valid payload, mapping the type and converting seconds to minutes', async () => {
    const res = await request(loadApp()).post('/api/workouts/webhook').send(valid);
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ type: 'running', name: 'Running', date: '2026-08-12', durationMin: 30, caloriesBurned: 320, externalId: 'hk-1', delivered: false });
    expect(JSON.parse(fs.readFileSync(dataFile, 'utf8')).workouts).toHaveLength(1);
  });

  it('coerces numeric strings for duration and calories', async () => {
    const res = await request(loadApp())
      .post('/api/workouts/webhook')
      .send({ ...valid, durationSec: '1800', caloriesBurned: ' 320.5 ' });
    expect(res.status).toBe(201);
    expect(res.body.durationMin).toBe(30);
    expect(res.body.caloriesBurned).toBe(320.5);
  });

  it('accepts durationMin and the raw `duration` (seconds) alias', async () => {
    const app = loadApp();
    const a = await request(app).post('/api/workouts/webhook').send({ date: '2026-08-12', durationMin: '45' });
    expect(a.status).toBe(201);
    expect(a.body.durationMin).toBe(45);
    const b = await request(app).post('/api/workouts/webhook').send({ date: '2026-08-12', duration: 600 });
    expect(b.body.durationMin).toBe(10);
  });

  it.each([
    ['missing duration', { date: '2026-08-12' }],
    ['zero duration', { ...valid, durationSec: 0 }],
    ['negative duration', { ...valid, durationSec: -60 }],
    ['non-numeric string duration', { ...valid, durationSec: 'abc' }],
    ['Infinity-like duration string', { ...valid, durationSec: 'Infinity' }],
    ['huge exponent overflowing to Infinity', { ...valid, durationSec: '1e999' }],
    ['object duration', { ...valid, durationSec: { n: 1 } }],
    ['missing date', { durationSec: 1800 }],
    ['unparseable date', { ...valid, date: 'not a date' }],
    ['negative calories', { ...valid, caloriesBurned: -5 }],
    ['non-numeric calories', { ...valid, caloriesBurned: 'lots' }],
    ['non-string name', { ...valid, name: { $gt: '' } }],
    ['over-long name', { ...valid, name: 'x'.repeat(201) }],
    ['non-string externalId', { ...valid, externalId: ['hk-1'] }],
    ['over-long externalId', { ...valid, externalId: 'x'.repeat(201) }],
    ['non-string type', { ...valid, type: 42 }],
    ['array body', [valid]],
  ])('rejects %s with a 400 JSON error', async (_label, body) => {
    const res = await request(loadApp()).post('/api/workouts/webhook').send(body);
    expect(res.status).toBe(400);
    expect(res.body.error).toEqual(expect.any(String));
    expect(fs.existsSync(dataFile)).toBe(false);
  });

  it('accepts name/externalId at exactly the 200-character cap', async () => {
    const res = await request(loadApp())
      .post('/api/workouts/webhook')
      .send({ ...valid, name: 'n'.repeat(200), externalId: 'e'.repeat(200) });
    expect(res.status).toBe(201);
  });

  it('answers malformed JSON with a 400 JSON body, not an HTML error page', async () => {
    const res = await request(loadApp())
      .post('/api/workouts/webhook')
      .set('Content-Type', 'application/json')
      .send('{"date": "2026-08-12",');
    expect(res.status).toBe(400);
    expect(res.headers['content-type']).toMatch(/application\/json/);
    expect(res.body).toEqual({ error: 'invalid JSON body' });
  });

  it('dedupes a re-fired automation on externalId', async () => {
    const app = loadApp();
    const first = await request(app).post('/api/workouts/webhook').send(valid);
    const second = await request(app).post('/api/workouts/webhook').send(valid);
    expect(second.status).toBe(200);
    expect(second.body.id).toBe(first.body.id);
    expect(JSON.parse(fs.readFileSync(dataFile, 'utf8')).workouts).toHaveLength(1);
  });
});

describe('WEBHOOK_SECRET', () => {
  it('when unset, the webhook is open', async () => {
    const res = await request(loadApp()).post('/api/workouts/webhook').send(valid);
    expect(res.status).toBe(201);
  });

  it('when set, the webhook rejects a missing or wrong X-Webhook-Secret and accepts the right one', async () => {
    const app = loadApp({ secret: 's3cret' });
    expect((await request(app).post('/api/workouts/webhook').send(valid)).status).toBe(401);
    expect((await request(app).post('/api/workouts/webhook').set('X-Webhook-Secret', 'nope').send(valid)).status).toBe(401);
    expect((await request(app).post('/api/workouts/webhook').set('X-Webhook-Secret', 's3cret').send(valid)).status).toBe(201);
  });

  // /pending and /ack are guarded by requireLoopback instead (the frontend runs
  // on the same machine and doesn't hold the secret) — see CLAUDE.md § Apple Health sync.
  it('does not gate the loopback-only /pending on the secret', async () => {
    const res = await request(loadApp({ secret: 's3cret' })).get('/api/workouts/pending');
    expect(res.status).toBe(200);
  });
});

describe('pending → ack flow', () => {
  it('lists undelivered workouts, then drops them from /pending once acked', async () => {
    const app = loadApp();
    const created = (await request(app).post('/api/workouts/webhook').send(valid)).body;

    const pending = await request(app).get('/api/workouts/pending');
    expect(pending.status).toBe(200);
    expect(pending.body.map((w) => w.id)).toEqual([created.id]);

    const ack = await request(app).post(`/api/workouts/${created.id}/ack`);
    expect(ack.status).toBe(200);
    expect(ack.body.delivered).toBe(true);

    expect((await request(app).get('/api/workouts/pending')).body).toEqual([]);
    const health = await request(app).get('/api/health');
    expect(health.body).toMatchObject({ workoutCount: 1, pendingCount: 0 });
  });

  it('keeps a delivered workout for webhook dedupe after the ack', async () => {
    const app = loadApp();
    const created = (await request(app).post('/api/workouts/webhook').send(valid)).body;
    await request(app).post(`/api/workouts/${created.id}/ack`);
    const again = await request(app).post('/api/workouts/webhook').send(valid);
    expect(again.status).toBe(200);
    expect((await request(app).get('/api/workouts/pending')).body).toEqual([]);
  });

  it('404s an ack for an unknown id', async () => {
    const res = await request(loadApp()).post('/api/workouts/does-not-exist/ack');
    expect(res.status).toBe(404);
  });

  it('persists across a restart via DATA_FILE', async () => {
    const created = (await request(loadApp()).post('/api/workouts/webhook').send(valid)).body;
    const pending = await request(loadApp()).get('/api/workouts/pending');
    expect(pending.body.map((w) => w.id)).toEqual([created.id]);
  });
});

describe('loadData', () => {
  it('tolerates a data file whose `workouts` is not an array', async () => {
    fs.writeFileSync(dataFile, JSON.stringify({ workouts: { oops: true } }));
    const app = loadApp();
    expect((await request(app).get('/api/workouts/pending')).body).toEqual([]);
    expect((await request(app).post('/api/workouts/webhook').send(valid)).status).toBe(201);
  });

  it('backs up and starts fresh on an unparseable data file', async () => {
    fs.writeFileSync(dataFile, '{not json');
    const app = loadApp();
    expect((await request(app).get('/api/workouts/pending')).body).toEqual([]);
    expect(fs.readdirSync(tmpDir).some((f) => f.startsWith('data.json.corrupt-'))).toBe(true);
  });
});

describe('CORS', () => {
  it('echoes an allowed frontend origin', async () => {
    const res = await request(loadApp()).get('/api/health').set('Origin', ALLOWED);
    expect(res.status).toBe(200);
    expect(res.headers['access-control-allow-origin']).toBe(ALLOWED);
  });

  it('also allows 127.0.0.1:5178', async () => {
    const res = await request(loadApp()).get('/api/health').set('Origin', 'http://127.0.0.1:5178');
    expect(res.headers['access-control-allow-origin']).toBe('http://127.0.0.1:5178');
  });

  it('refuses a disallowed origin with 403 and no CORS header', async () => {
    const res = await request(loadApp()).get('/api/workouts/pending').set('Origin', 'http://evil.example');
    expect(res.status).toBe(403);
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('answers a preflight from an allowed origin', async () => {
    const res = await request(loadApp())
      .options('/api/workouts/x/ack')
      .set('Origin', ALLOWED)
      .set('Access-Control-Request-Method', 'POST');
    expect(res.status).toBe(204);
    expect(res.headers['access-control-allow-origin']).toBe(ALLOWED);
  });

  it('leaves requests with no Origin (the iPhone Shortcut) alone', async () => {
    const res = await request(loadApp()).post('/api/workouts/webhook').send(valid);
    expect(res.status).toBe(201);
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });
});

describe('LOOPBACK_ONLY — /pending and /ack from another address', () => {
  // supertest always connects over loopback, so fake the peer address.
  const fromLan = (app) => (req, res) => {
    Object.defineProperty(req.socket, 'remoteAddress', { value: '10.0.0.5', configurable: true });
    app(req, res);
  };

  afterEach(() => {
    delete process.env.LOOPBACK_ONLY;
  });

  it('refuses them by default', async () => {
    delete process.env.LOOPBACK_ONLY;
    const res = await request(fromLan(loadApp())).get('/api/workouts/pending');
    expect(res.status).toBe(403);
  });

  it('serves them behind the proxy when LOOPBACK_ONLY=false', async () => {
    process.env.LOOPBACK_ONLY = 'false';
    const res = await request(fromLan(loadApp())).get('/api/workouts/pending');
    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });
});

describe('WORKOUT_SYNC_USERS — the queue belongs to one person', () => {
  afterEach(() => {
    delete process.env.WORKOUT_SYNC_USERS;
  });

  async function withQueuedWorkout() {
    const app = loadApp();
    const posted = await request(app).post('/api/workouts/webhook').send(valid);
    return { app, id: posted.body.id };
  }

  it('unset (local dev): anyone on this machine may read and ack, as before', async () => {
    const { app } = await withQueuedWorkout();
    const res = await request(app).get('/api/workouts/pending');
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
  });

  it('set: the owner reads and acks, by username or by email', async () => {
    process.env.WORKOUT_SYNC_USERS = 'vadym, Owner@Example.com';
    const { app, id } = await withQueuedWorkout();
    const byUser = await request(app).get('/api/workouts/pending').set('Remote-User', 'vadym');
    expect(byUser.status).toBe(200);
    expect(byUser.body).toHaveLength(1);
    const ack = await request(app).post(`/api/workouts/${id}/ack`).set('Remote-Email', 'owner@example.com');
    expect(ack.status).toBe(200);
  });

  it('set: anyone else gets 403 and the workout stays queued for the owner', async () => {
    process.env.WORKOUT_SYNC_USERS = 'vadym';
    const { app, id } = await withQueuedWorkout();
    expect((await request(app).get('/api/workouts/pending').set('Remote-User', 'joyce')).status).toBe(403);
    expect((await request(app).get('/api/workouts/pending')).status).toBe(403); // no identity at all
    expect((await request(app).post(`/api/workouts/${id}/ack`).set('Remote-User', 'joyce')).status).toBe(403);
    const owner = await request(app).get('/api/workouts/pending').set('Remote-User', 'vadym');
    expect(owner.body.map((w) => w.id)).toEqual([id]);
  });

  it('the webhook itself is not affected (the iPhone has no login)', async () => {
    process.env.WORKOUT_SYNC_USERS = 'vadym';
    const res = await request(loadApp()).post('/api/workouts/webhook').send(valid);
    expect(res.status).toBe(201);
  });
});
