// Orbit's backups to the owner's Google Drive: connect, choose a folder, schedule, retention,
// progress, test restore. The page is the hub's /settings; this is its API, under /__drive.
//
// The person signs in at Google and picks what Orbit may use; the backups are encrypted here,
// before they leave. Only the owner (BACKUP_OWNER, default the first of ORBIT_PEOPLE) gets in.
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const { createStore, badSetting } = require('./store');
const { createGoogle, DriveError } = require('./google');
const { createRclone } = require('./rclone');
const { createRunner } = require('./runner');
const { timeOf } = require('./retention');
const { parsePeople, findPerson } = require('./people');
const { isLocalRequest } = require('./localRequest');

const DEFAULT_FOLDER = 'Orbit backups';
const SIGN_IN_MINUTES = 15;
const normalizeIp = (ip) => String(ip || '').replace(/^::ffff:/, '');

function createApp({
  stateDir,
  sourceDir,
  workDir,
  people,
  owner = people[0]?.id,
  publicUrl,
  clientId = '',
  clientSecret = '',
  trustedProxies = ['127.0.0.1', '::1'],
  devUser = null,
  googleBases = {},
  rcloneBin,
  remoteEnv,
  tarBin,
  fetchImpl,
  now = Date.now,
  log = console,
}) {
  if (!people.length) throw new Error('no people configured (ORBIT_PEOPLE)');
  if (!people.some((p) => p.id === owner)) throw new Error(`BACKUP_OWNER "${owner}" is not in ORBIT_PEOPLE`);
  if (devUser && !people.some((p) => p.id === devUser)) throw new Error(`DEV_USER "${devUser}" is not in ORBIT_PEOPLE`);
  const origin = new URL(publicUrl).origin;
  const configured = Boolean(clientId && clientSecret);
  const store = createStore(stateDir);
  const google = createGoogle({ clientId, clientSecret, redirectUri: `${origin}/__drive/callback`, fetchImpl, now, ...googleBases });
  const runner = createRunner({ sourceDir, workDir, store, google, googleApp: { clientId, clientSecret }, rclone: createRclone({ bin: rcloneBin, remoteEnv }), now, tarBin, log });
  const trusted = new Set(trustedProxies.map(normalizeIp));
  const signIns = new Map(); // state → { until, pick }

  const app = express();
  app.disable('x-powered-by');
  app.locals.runner = runner;
  app.locals.store = store;
  app.get('/health', (req, res) => res.json({ ok: true }));

  // Same rule as sync-server: the login headers are believed only from Caddy.
  function identify(req) {
    if (!trusted.has(normalizeIp(req.socket.remoteAddress))) return null;
    const person = findPerson(people, req.get('remote-user'), req.get('remote-email'));
    if (person) return person;
    if (devUser && isLocalRequest(req)) return findPerson(people, req.get('x-orbit-dev-user')) || people.find((p) => p.id === devUser);
    return null;
  }

  const drive = express.Router();
  drive.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    if (identify(req)?.id !== owner) return res.status(403).json({ error: 'NOT_OWNER' });
    // The other apps are "same site" to the browser, cookie included: changes only from the hub.
    if (req.method !== 'GET' && req.get('origin') !== origin) return res.status(403).json({ error: 'BAD_ORIGIN' });
    next();
  });
  drive.use(express.json({ limit: '20kb' }));

  const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch(next);
  const need = (test, code, status = 409) => {
    if (!test) throw Object.assign(new DriveError(code), { status });
  };

  let about = { at: 0, for: null, value: null }; // Drive's free space, asked at most every 5 minutes
  async function space() {
    const { tokens } = store.get();
    if (!tokens) return null;
    if (about.for !== tokens.refreshToken || now() - about.at > 300000) {
      const value = await google.about(tokens).catch((err) => ({ error: err.code || 'GOOGLE' }));
      about = { at: now(), for: tokens.refreshToken, value };
    }
    return about.value;
  }
  let parts = { at: 0, value: [] };
  function dataParts() {
    if (now() - parts.at > 60000) parts = { at: now(), value: runner.parts() };
    return parts.value;
  }

  function status() {
    const s = store.get();
    return {
      configured,
      redirectUri: `${origin}/__drive/callback`,
      connected: Boolean(s.tokens),
      account: s.account,
      folder: s.folder,
      settings: s.settings,
      hasKey: Boolean(s.key),
      keySaved: s.keySaved,
      job: runner.job(),
      nextAt: runner.nextAt(),
      retrying: Boolean(s.retry),
      history: s.history.map(({ sha256, ...h }) => h),
      parts: dataParts(),
    };
  }

  drive.get('/status', (req, res) => res.json(status()));
  drive.get('/space', wrap(async (req, res) => res.json({ space: await space() })));

  // ── Connecting ────────────────────────────────────────────────────────────────────────────
  drive.post('/connect', (req, res) => {
    need(configured, 'NOT_CONFIGURED', 503);
    const pick = req.body?.pick === true;
    need(!pick || store.get().tokens, 'NOT_CONNECTED');
    for (const [k, v] of signIns) if (v.until < now()) signIns.delete(k);
    const state = crypto.randomBytes(24).toString('base64url');
    signIns.set(state, { until: now() + SIGN_IN_MINUTES * 60000, pick });
    res.json({ url: google.authUrl({ state, pick }) });
  });

  async function finishSignIn(query) {
    const signIn = signIns.get(String(query.state));
    signIns.delete(String(query.state));
    // Without this a stranger could send the owner a link that connects the stranger's Drive.
    if (!signIn || signIn.until < now()) return 'EXPIRED';
    if (query.error || !query.code) return 'DENIED';
    if (runner.job()) return 'BUSY';
    const tokens = await google.exchange(String(query.code));
    const me = await google.about(tokens);
    let folder;
    if (signIn.pick) {
      const picked = String(query.picked_file_ids || '').split(',')[0];
      if (!picked) return 'NO_FOLDER';
      folder = await google.folder(tokens, picked);
      await google.probe(tokens, folder.id);
    } else {
      const old = store.get().folder;
      folder = old && (await google.folder(tokens, old.id).catch(() => null));
      if (!folder) folder = (await google.folders(tokens)).find((f) => f.name === DEFAULT_FOLDER) || (await google.createFolder(tokens, DEFAULT_FOLDER));
    }
    const s = store.get();
    store.save({
      tokens,
      folder,
      account: { email: me.email, name: me.name },
      // Made once and kept for good, also after disconnecting: old backups open only with it.
      key: s.key || { password: crypto.randomBytes(32).toString('base64url'), salt: crypto.randomBytes(32).toString('base64url') },
      scheduleFrom: s.tokens ? s.scheduleFrom : now(),
      retry: null,
    });
    return signIn.pick ? 'FOLDER' : 'CONNECTED';
  }

  // Google sends the browser back here.
  drive.get('/callback', wrap(async (req, res) => {
    const result = await finishSignIn(req.query).catch((err) => {
      log.error('drive-backup: sign-in failed:', err.message);
      return err instanceof DriveError ? err.code : 'FAILED';
    });
    res.redirect(302, `${origin}/settings?drive=${result}`);
  }));

  drive.post('/disconnect', wrap(async (req, res) => {
    need(!runner.job(), 'BUSY');
    const { tokens } = store.get();
    store.save({ tokens: null, account: null, retry: null });
    if (tokens) await google.revoke(tokens);
    res.json(status());
  }));

  // ── Folder ────────────────────────────────────────────────────────────────────────────────
  const tokensOrFail = () => {
    need(store.get().tokens, 'NOT_CONNECTED');
    return store.get().tokens;
  };
  drive.get('/folders', wrap(async (req, res) => res.json({ folders: await google.folders(tokensOrFail()) })));
  drive.post('/folder', wrap(async (req, res) => {
    const tokens = tokensOrFail();
    need(!runner.job(), 'BUSY');
    const { id, name } = req.body || {};
    let folder;
    if (typeof id === 'string' && /^[\w-]{5,200}$/.test(id)) {
      folder = await google.folder(tokens, id);
      await google.probe(tokens, folder.id);
    } else {
      const clean = typeof name === 'string' ? name.trim() : '';
      need(clean.length >= 1 && clean.length <= 100, 'BAD_NAME', 400);
      folder = await google.createFolder(tokens, clean);
    }
    store.save({ folder });
    res.json(status());
  }));

  // ── Settings, key, jobs ───────────────────────────────────────────────────────────────────
  drive.put('/settings', (req, res) => {
    const bad = badSetting(req.body);
    if (bad) return res.status(400).json({ error: 'BAD_SETTING', field: bad });
    const s = store.get();
    const next = { ...s.settings, ...req.body };
    const timing = ['mode', 'everyHours', 'at', 'weekday', 'timeZone'].some((k) => next[k] !== s.settings[k]);
    // A new schedule counts from now, so moving the time never starts a "missed" run at once.
    store.save({ settings: next, ...(timing ? { scheduleFrom: now(), retry: null } : {}) });
    res.json(status());
  });

  // POST, so the key never sits in a history or a prefetch.
  drive.post('/key', (req, res) => {
    const { key } = store.get();
    need(key, 'NOT_CONNECTED');
    res.json({ password: key.password, salt: key.salt });
  });
  drive.post('/key/saved', (req, res) => {
    need(store.get().key, 'NOT_CONNECTED');
    store.save({ keySaved: true });
    res.json(status());
  });

  drive.post('/run', (req, res) => {
    tokensOrFail();
    need(runner.start('backup', 'manual'), 'BUSY');
    res.status(202).json(status());
  });
  drive.post('/cancel', (req, res) => {
    runner.cancel();
    res.json(status());
  });
  drive.get('/backups', wrap(async (req, res) => {
    tokensOrFail();
    const { verified } = store.get();
    const files = (await runner.list()).filter((f) => timeOf(f.name) !== null);
    res.json({ backups: files.map((f) => ({ ...f, at: timeOf(f.name), verified: verified[f.name] || null })).sort((a, b) => b.at - a.at) });
  }));
  drive.post('/verify', (req, res) => {
    tokensOrFail();
    const { name } = req.body || {};
    need(typeof name === 'string' && timeOf(name) !== null, 'NO_SUCH_BACKUP', 400);
    need(runner.start('verify', 'manual', name), 'BUSY');
    res.status(202).json(status());
  });

  app.use('/__drive', drive);
  app.use((req, res) => res.status(404).json({ error: 'NOT_FOUND' }));
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err instanceof DriveError) return res.status(err.status || 502).json({ error: err.code });
    if (err.status && err.status < 500) return res.status(err.status).json({ error: 'BAD_REQUEST' });
    log.error('drive-backup:', err);
    res.status(500).json({ error: 'FAILED' });
  });
  return app;
}

function configFromEnv(env) {
  return {
    stateDir: env.STATE_DIR || path.join(__dirname, 'data', 'state'),
    sourceDir: env.SOURCE_DIR || path.join(__dirname, 'data', 'source'),
    workDir: env.WORK_DIR || path.join(__dirname, 'data', 'work'),
    people: parsePeople(env.ORBIT_PEOPLE || 'vadym|Vadym Polianskyi|vadym|en;joyce|Joyce Polianskyi|joyce|pt'),
    owner: env.BACKUP_OWNER || undefined,
    publicUrl: env.PUBLIC_URL || 'http://localhost:5176',
    clientId: env.GOOGLE_CLIENT_ID,
    clientSecret: env.GOOGLE_CLIENT_SECRET,
    trustedProxies: (env.TRUSTED_PROXIES || '127.0.0.1,::1').split(',').map((s) => s.trim()).filter(Boolean),
    devUser: env.DEV_USER || null,
  };
}

if (require.main === module) {
  const config = configFromEnv(process.env);
  require('fs').mkdirSync(config.sourceDir, { recursive: true });
  const app = createApp(config);
  const port = Number(process.env.PORT) || 8753;
  const host = process.env.HOST || '127.0.0.1';
  app.listen(port, host, () => console.log(`Drive backup on http://${host}:${port}`));
  setInterval(() => app.locals.runner.tick(), 30000);
}

module.exports = { createApp, configFromEnv };
