// Orbit AI server: the only place that holds the OpenAI key.
//
//   GET  /__ai/status        is it set up, what this month cost, how much is left
//   GET  /__ai/last/:task    the last saved review of that kind (free)
//   POST /__ai/run           { task, facts, question?, history?, lang, refresh? }
//   POST /internal/complete  event-scout's server only (never routed by Caddy)
//
// Nothing here runs on a timer or on page load: a call happens when a person presses a
// button. Three things keep it cheap: a small model with short answers, saved answers for
// unchanged data, and a hard monthly budget checked against each call's worst case.
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const openai = require('./openai');
const { createStore, localDay } = require('./store');
const { TASKS, buildPrompt } = require('./tasks');
const { parsePeople, findPerson, LANGS } = require('./people');
const { isLocalRequest } = require('./localRequest');

const MAX_FACTS_CHARS = 30000;
const MAX_QUESTION_CHARS = 1000;
const MAX_HISTORY = 6;
const MAX_HISTORY_CHARS = 1500;

const normalizeIp = (ip) => String(ip || '').replace(/^::ffff:/, '');
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

class Refused extends Error {
  constructor(status, code) {
    super(code);
    this.status = status;
    this.code = code;
  }
}

function createApp({
  dataDir,
  people,
  apiKey = '',
  model = openai.DEFAULT_MODEL,
  baseUrl = 'https://api.openai.com/v1',
  budgetUsd = 3,
  dailyLimit = 40,
  trustedProxies = ['127.0.0.1', '::1'],
  devUser = null,
  fetchImpl,
  now = () => new Date(),
}) {
  if (!people.length) throw new Error('no people configured (ORBIT_PEOPLE)');
  if (devUser && !people.some((p) => p.id === devUser)) throw new Error(`DEV_USER "${devUser}" is not in ORBIT_PEOPLE`);
  const store = createStore(dataDir, { now });
  const cfg = { apiKey, model, baseUrl, fetchImpl };
  const trusted = new Set(trustedProxies.map(normalizeIp));
  const inFlight = new Map(); // same question twice at once (two tabs) = one call

  const app = express();
  app.disable('x-powered-by');

  // Same rule as sync-server: the login headers are believed only from Caddy; DEV_USER
  // (never set in production) names whoever asks from this machine.
  function identify(req) {
    const ip = normalizeIp(req.socket.remoteAddress);
    if (!trusted.has(ip)) return null;
    const person = findPerson(people, req.get('remote-user'), req.get('remote-email'));
    if (person) return person;
    if (devUser && isLocalRequest(req)) {
      return findPerson(people, req.get('x-orbit-dev-user')) || people.find((p) => p.id === devUser);
    }
    return null;
  }

  /** One paid call, inside the budget. */
  async function spend(taskName, personId, request) {
    if (!apiKey) throw new Refused(503, 'NOT_CONFIGURED');
    const worst = openai.worstCaseUsd(model, {
      chars: request.instructions.length + request.input.length + (request.schema ? JSON.stringify(request.schema).length : 0),
      maxOutputTokens: request.maxOutputTokens,
      maxSearches: request.webSearch?.maxCalls,
    });
    const settle = store.reserve(worst, budgetUsd);
    if (!settle) throw new Refused(402, 'BUDGET');
    try {
      const { text, cost } = await openai.complete(cfg, request);
      settle(cost, taskName, personId);
      return { text, cost };
    } catch (err) {
      // No usage came back (a timeout, a dropped connection): OpenAI may still have
      // charged for it, so count the worst case.
      settle(err.cost ?? worst, taskName, personId);
      throw err;
    }
  }

  const ai = express.Router();
  ai.use(express.json({ limit: '200kb' }));
  ai.use((req, res, next) => {
    const me = identify(req);
    if (!me) return res.status(403).json({ error: 'unknown person' });
    req.me = me;
    res.set('Cache-Control', 'no-store');
    next();
  });

  const slotOf = (taskName, person, lang) => `${taskName}:${TASKS[taskName].scope === 'shared' ? 'shared' : person.id}:${lang}`;

  ai.get('/status', (req, res) => {
    res.json({
      configured: Boolean(apiKey),
      model,
      budgetUsd,
      spentUsd: store.spent(),
      callsToday: store.callsToday(req.me.id),
      dailyLimit,
      byTask: store.monthSummary().byTask,
    });
  });

  ai.get('/last/:task', (req, res) => {
    const task = Object.hasOwn(TASKS, req.params.task) ? TASKS[req.params.task] : null;
    if (!task?.keep) return res.status(404).json({ error: 'unknown task' });
    const lang = LANGS.includes(req.query.lang) ? req.query.lang : 'en';
    res.json({ answer: store.latest(slotOf(req.params.task, req.me, lang)) });
  });

  ai.post('/run', async (req, res) => {
    const { task: taskName, facts, question, history, lang, refresh } = req.body || {};
    const task = typeof taskName === 'string' && Object.hasOwn(TASKS, taskName) ? TASKS[taskName] : null;
    if (!task) return res.status(400).json({ error: 'unknown task' });
    if (!LANGS.includes(lang)) return res.status(400).json({ error: 'lang must be en or pt' });
    if (!isObject(facts) || JSON.stringify(facts).length > MAX_FACTS_CHARS) return res.status(400).json({ error: 'facts must be an object, not too large' });
    const q = typeof question === 'string' ? question.trim() : '';
    if (task.kind === 'ask' && (!q || q.length > MAX_QUESTION_CHARS)) return res.status(400).json({ error: `question must have 1 to ${MAX_QUESTION_CHARS} characters` });
    const past = (Array.isArray(history) ? history : [])
      .filter((h) => isObject(h) && (h.role === 'user' || h.role === 'assistant') && typeof h.text === 'string')
      .slice(-MAX_HISTORY)
      .map((h) => ({ role: h.role, text: h.text.slice(0, MAX_HISTORY_CHARS) }));

    const today = localDay(now());
    const prompt = buildPrompt(task, { facts, question: task.kind === 'ask' ? q : '', history: past, lang, today });
    const key = crypto.createHash('sha256').update(JSON.stringify([taskName, model, prompt])).digest('hex');
    if (task.keep && !refresh) {
      const hit = store.cached(key);
      if (hit) {
        store.remember(key, slotOf(taskName, req.me, lang), hit);
        return res.json({ answer: hit, cached: true });
      }
    }
    try {
      if (!inFlight.has(key)) {
        if (store.callsToday(req.me.id) >= dailyLimit) throw new Refused(429, 'DAILY_LIMIT');
        const job = spend(taskName, req.me.id, { ...prompt, schema: task.schema, maxOutputTokens: task.maxOutputTokens, effort: task.effort }).then(({ text, cost }) => {
          const answer = { result: JSON.parse(text), at: now().toISOString(), costUsd: cost };
          if (task.keep) store.remember(key, slotOf(taskName, req.me, lang), answer);
          return answer;
        });
        inFlight.set(key, job);
        const done = () => inFlight.delete(key);
        job.then(done, done);
      }
      res.json({ answer: await inFlight.get(key), cached: false });
    } catch (err) {
      sendError(res, err);
    }
  });

  function sendError(res, err) {
    if (err instanceof Refused) return res.status(err.status).json({ error: err.code });
    if (err instanceof openai.OpenAiError) {
      console.error(`[ai] ${err.kind}: ${err.message}`);
      return res.status(502).json({ error: err.kind.toUpperCase() });
    }
    console.error(`[ai] ${err.message}`);
    res.status(502).json({ error: 'UPSTREAM' });
  }

  app.use('/__ai', ai);

  // For event-scout's server, which keeps its own prompts. Reachable only inside the Docker
  // network (Caddy routes nothing but /__ai/*) or on loopback in development; a browser
  // always sends Origin on a POST, so no web page can use it.
  app.post('/internal/complete', express.json({ limit: '200kb' }), async (req, res) => {
    if (req.get('origin')) return res.status(403).json({ error: 'not for browsers' });
    const { label, instructions, input, maxOutputTokens, webSearch } = req.body || {};
    if (!/^[a-z]+\.[a-z]+$/.test(label || '') || typeof instructions !== 'string' || typeof input !== 'string' || !input) {
      return res.status(400).json({ error: 'label, instructions and input are required' });
    }
    try {
      const { text, cost } = await spend(label, null, {
        instructions,
        input,
        maxOutputTokens: Math.min(16000, Math.max(200, Number(maxOutputTokens) || 4000)),
        webSearch: webSearch ? { city: String(webSearch.city || ''), region: String(webSearch.region || ''), maxCalls: Math.min(6, Math.max(1, Number(webSearch.maxCalls) || 3)) } : undefined,
        timeoutMs: 150000,
      });
      res.json({ text, costUsd: cost });
    } catch (err) {
      sendError(res, err);
    }
  });
  app.get('/internal/status', (req, res) => res.json({ configured: Boolean(apiKey), model, budgetUsd, spentUsd: store.spent() }));

  app.get('/health', (req, res) => res.json({ ok: true }));
  app.use((err, req, res, _next) => {
    const status = err.status || err.statusCode || 500;
    if (status >= 500) console.error('[ai]', err);
    res.status(status).json({ error: status >= 500 ? 'server error' : err.message });
  });
  return app;
}

/** A number from the environment; unset or blank = the default, 0 stays 0. */
function numberOr(value, fallback) {
  const n = Number(value);
  return value === undefined || String(value).trim() === '' || !Number.isFinite(n) || n < 0 ? fallback : n;
}

function configFromEnv(env = process.env) {
  return {
    dataDir: env.DATA_DIR || path.join(__dirname, 'data'),
    people: parsePeople(env.ORBIT_PEOPLE || 'vadym|Vadym Polianskyi|vadym|en;joyce|Joyce Example|joyce|pt'),
    apiKey: (env.OPENAI_API_KEY || '').trim(),
    model: env.OPENAI_MODEL || openai.DEFAULT_MODEL,
    baseUrl: env.OPENAI_BASE_URL || 'https://api.openai.com/v1',
    budgetUsd: numberOr(env.AI_MONTHLY_BUDGET_USD, 3),
    dailyLimit: numberOr(env.AI_DAILY_LIMIT, 40),
    trustedProxies: (env.TRUSTED_PROXIES || '127.0.0.1,::1').split(',').map((s) => s.trim()).filter(Boolean),
    devUser: env.DEV_USER || null,
  };
}

if (require.main === module) {
  const config = configFromEnv();
  const port = Number(process.env.PORT) || 8752;
  const host = process.env.HOST || '127.0.0.1';
  createApp(config).listen(port, host, () => {
    console.log(`[ai] listening on http://${host}:${port}, model ${config.model}, budget US$${config.budgetUsd}/month, key ${config.apiKey ? 'set' : 'MISSING'}`);
  });
}

module.exports = { createApp, configFromEnv };
