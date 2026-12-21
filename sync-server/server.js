// Orbit sync server: one JSON document per app and scope, so Finança and Investments are
// shared by the household while Fitness and Goals belong to each person.
//
//   GET /__sync/me                     who is asking, their language, and who else is in the household
//   PUT /__sync/prefs                  { lang } → saves the asker's language (en | pt)
//   GET /__sync/docs/:app/:scope       { rev, updatedAt, updatedBy, data } | 404
//       ?since=<rev>                   { rev, unchanged: true } when nothing changed
//   GET /__sync/docs/:app/:scope/rev/:n  an older revision, while history keeps it
//   PUT /__sync/docs/:app/:scope       { baseRev, data, force? } → { rev } | 409
//
// Identity comes from the Remote-User / Remote-Email headers tinyauth hands to Caddy
// (copy_headers), trusted only when the request comes from a TRUSTED_PROXIES address.
const fs = require('fs');
const path = require('path');
const express = require('express');
const { createDocStore } = require('./docStore');
const { parsePeople, findPerson, LANGS } = require('./people');

// shared: one document for everybody. person: one per person; `othersCanRead` allows the
// view-only switch (fitness), otherwise another person's document is off limits.
const APPS = {
  finance: { kind: 'shared' },
  investment: { kind: 'shared' },
  fitness: { kind: 'person', othersCanRead: true },
  goals: { kind: 'person', othersCanRead: false },
};

// A save that leaves a list of >= SHRINK_MIN items with half or fewer is refused unless the
// client says `force`. It's the same rule as Finança's local shrink guard: losing most of a
// list at once is nearly always a bug (a stale tab, a failed load), not an intention.
const SHRINK_MIN = 20;

function normalizeIp(ip) {
  return String(ip || '').replace(/^::ffff:/, '');
}

// Looks a few levels deep, because a document holds each store's persisted
// `{ state: { entries: [...] }, version }` under its storage key.
function findShrink(before, after, prefix = '', depth = 0) {
  if (!isPlainObject(before) || depth > 3) return null;
  const next = isPlainObject(after) ? after : {};
  for (const [key, old] of Object.entries(before)) {
    const pathKey = prefix ? `${prefix}.${key}` : key;
    if (Array.isArray(old)) {
      if (old.length < SHRINK_MIN) continue;
      const len = Array.isArray(next[key]) ? next[key].length : 0;
      if (len <= old.length / 2) return { key: pathKey, before: old.length, after: len };
    } else if (isPlainObject(old)) {
      const found = findShrink(old, next[key], pathKey, depth + 1);
      if (found) return found;
    }
  }
  return null;
}

function isPlainObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

function createApp({
  dataDir,
  people,
  trustedProxies = ['127.0.0.1', '::1'],
  devUser = null,
  historyKeep = 30,
}) {
  if (!people.length) throw new Error('no people configured (ORBIT_PEOPLE)');
  if (devUser && !people.some((p) => p.id === devUser)) throw new Error(`DEV_USER "${devUser}" is not in ORBIT_PEOPLE`);
  const store = createDocStore(dataDir, { historyKeep });

  // Each person's own settings (today only the language), DATA_DIR/prefs/<id>.json.
  const prefsPath = (id) => path.join(dataDir, 'prefs', `${id}.json`);
  function readPrefs(id) {
    try {
      return JSON.parse(fs.readFileSync(prefsPath(id), 'utf8'));
    } catch {
      return {};
    }
  }
  function writePrefs(id, prefs) {
    const file = prefsPath(id);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(prefs));
    fs.renameSync(tmp, file);
  }
  // Their own choice, else the ORBIT_PEOPLE default, else English.
  const langOf = (person) => {
    const saved = readPrefs(person.id).lang;
    return LANGS.includes(saved) ? saved : person.lang || 'en';
  };
  const trusted = new Set(trustedProxies.map(normalizeIp));
  const app = express();
  app.disable('x-powered-by');

  function identify(req) {
    const ip = normalizeIp(req.socket.remoteAddress);
    if (!trusted.has(ip)) return null;
    const person = findPerson(people, req.get('remote-user'), req.get('remote-email'));
    if (person) return person;
    // Local development has no tinyauth in front: requests from this machine act as
    // DEV_USER, or as whoever X-Orbit-Dev-User names (how tests and a second tab act as
    // the other person). Never active in production, where DEV_USER is unset.
    if (devUser && (ip === '127.0.0.1' || ip === '::1')) {
      return findPerson(people, req.get('x-orbit-dev-user')) || people.find((p) => p.id === devUser);
    }
    return null;
  }

  const router = express.Router();
  router.use(express.json({ limit: '25mb' }));
  router.use((req, res, next) => {
    const me = identify(req);
    if (!me) return res.status(403).json({ error: 'unknown person' });
    req.me = me;
    res.set('Cache-Control', 'no-store');
    next();
  });

  router.get('/me', (req, res) => {
    res.json({
      id: req.me.id,
      name: req.me.name,
      lang: langOf(req.me),
      people: people.map(({ id, name }) => ({ id, name })),
    });
  });

  router.put('/prefs', (req, res) => {
    const { lang } = req.body || {};
    if (!LANGS.includes(lang)) return res.status(400).json({ error: `lang must be one of ${LANGS.join(', ')}` });
    writePrefs(req.me.id, { ...readPrefs(req.me.id), lang });
    res.json({ lang });
  });

  function resolve(req, res, mode) {
    const { app: appName, scope } = req.params;
    const spec = APPS[appName];
    if (!spec) {
      res.status(404).json({ error: 'unknown app' });
      return null;
    }
    if (spec.kind === 'shared') {
      if (scope !== 'shared') {
        res.status(404).json({ error: `${appName} only has a shared document` });
        return null;
      }
      return spec;
    }
    if (!people.some((p) => p.id === scope)) {
      res.status(404).json({ error: 'unknown person' });
      return null;
    }
    if (scope !== req.me.id && (mode === 'write' || !spec.othersCanRead)) {
      res.status(403).json({ error: `this ${appName} data belongs to ${scope}` });
      return null;
    }
    return spec;
  }

  router.get('/docs/:app/:scope', (req, res) => {
    if (!resolve(req, res, 'read')) return;
    const doc = store.read(req.params.app, req.params.scope);
    if (!doc) return res.status(404).json({ error: 'no document yet', rev: 0 });
    if (req.query.since !== undefined && Number(req.query.since) === doc.rev) {
      return res.json({ rev: doc.rev, unchanged: true });
    }
    res.json(doc);
  });

  // An older revision, from history: the base a client needs to merge changes it made
  // before a reload against what others saved since. 404 once it has been pruned.
  router.get('/docs/:app/:scope/rev/:rev', (req, res) => {
    if (!resolve(req, res, 'read')) return;
    const doc = store.readRev(req.params.app, req.params.scope, Number(req.params.rev));
    if (!doc) return res.status(404).json({ error: 'revision not kept' });
    res.json(doc);
  });

  router.put('/docs/:app/:scope', (req, res) => {
    if (!resolve(req, res, 'write')) return;
    const { baseRev, data, force } = req.body || {};
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      return res.status(400).json({ error: 'data must be an object' });
    }
    if (!Number.isInteger(baseRev) || baseRev < 0) {
      return res.status(400).json({ error: 'baseRev must be a non-negative integer' });
    }
    const current = store.read(req.params.app, req.params.scope);
    const currentRev = current?.rev ?? 0;
    if (baseRev !== currentRev) {
      // Someone saved in between: the client merges this with its own changes and retries.
      return res.status(409).json({ error: 'stale', ...(current || { rev: 0, data: null }) });
    }
    const shrink = !force && findShrink(current?.data, data);
    if (shrink) {
      return res.status(409).json({ error: 'shrunk', shrink, rev: currentRev });
    }
    const doc = store.write(req.params.app, req.params.scope, data, req.me.id);
    res.json({ rev: doc.rev, updatedAt: doc.updatedAt, updatedBy: doc.updatedBy });
  });

  app.use('/__sync', router);
  app.get('/health', (req, res) => res.json({ ok: true }));
  app.use((err, req, res, _next) => {
    const status = err.status || err.statusCode || 500;
    if (status >= 500) console.error('[sync]', err);
    res.status(status).json({ error: status >= 500 ? 'server error' : err.message });
  });
  return app;
}

function configFromEnv(env = process.env) {
  return {
    dataDir: env.DATA_DIR || path.join(__dirname, 'data'),
    people: parsePeople(env.ORBIT_PEOPLE || 'vadym|Vadym Polianskyi|vadym|en;joyce|Joyce Example|joyce|pt'),
    trustedProxies: (env.TRUSTED_PROXIES || '127.0.0.1,::1').split(',').map((s) => s.trim()).filter(Boolean),
    devUser: env.DEV_USER || null,
    historyKeep: Number(env.HISTORY_KEEP) || 30,
  };
}

if (require.main === module) {
  const config = configFromEnv();
  const app = createApp(config);
  const port = Number(process.env.PORT) || 8749;
  const host = process.env.HOST || '127.0.0.1';
  app.listen(port, host, () => {
    console.log(
      `[sync] listening on http://${host}:${port}, data in ${config.dataDir}, people: ${config.people.map((p) => p.id).join(', ')}` +
        (config.devUser ? `, dev user ${config.devUser}` : '')
    );
  });
}

module.exports = { createApp, configFromEnv, findShrink, APPS };
