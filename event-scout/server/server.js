const path = require('path');
// Explicit path so the key in server/.env is found no matter which directory
// the process was started from. Skipped under tests so a developer's real
// keys never leak into (or change the outcome of) the test suite.
if (process.env.NODE_ENV !== 'test') require('dotenv').config({ path: path.join(__dirname, '.env'), quiet: true });
const express = require('express');
const { refuseRebinding } = require('./localRequest');
const cors = require('cors');
const crypto = require('crypto');
const fs = require('fs');
const { researchArea } = require('./sources');
const { callsFor } = require('./sources/openaiSearch');
const aiServer = require('./ai/aiServer');
const { ensureRegionInfo, groupIntoAreas } = require('./sources/areas');
const { SEARCH_FACETS, FACETS_BY_ID } = require('./sources/facets');
const { generateEventAiNote } = require('./ai/eventNote');
const { AiNotConfiguredError } = require('./ai/client');
const { testGeminiAccess, classifyGeminiError, GeminiNotConfiguredError } = require('./ai/geminiClient');
// Module objects (not destructured) where tests swap functions after load.
const curate = require('./ai/curate');
const reflect = require('./ai/reflect');
const images = require('./images');
const illustrate = require('./images/illustrate');
const learningLib = require('./ranking/learning');
const { rankEvents } = require('./ranking/score');
const { buildTasteBrief } = require('./ranking/profile');
const { TAG_SET, SEED_TAG_WEIGHTS } = require('./ranking/tags');
const { normalizeTitle: normalizeTitleForDedup, sameEvent, localDay } = require('./sources/eventMatch');

const app = express();
const PORT = process.env.PORT || 8745;
// Bound to loopback only — the API holds a paid Gemini key and personal data,
// and nothing outside this machine needs it (hub + frontend are both local).
const HOST = process.env.HOST || '127.0.0.1';
// Only the Event Scout frontend and the hub may call this API from a browser.
// Requests with no Origin (curl, the Vite dev proxy) are still allowed.
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || 'http://localhost:5175,http://localhost:5176')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);
const RESEARCH_COOLDOWN_MS = 60 * 1000;
// Overridable so tests (and anyone running a second instance) can point at a
// throwaway file. data.json is gitignored — it holds personal data.
const DATA_FILE = process.env.DATA_FILE || path.join(__dirname, 'data.json');
// Generated AI illustrations (gitignored). Defaults next to the data file, so a
// test's temp DATA_FILE gets its own temp cache too.
const IMAGE_CACHE_DIR = process.env.IMAGE_CACHE_DIR || path.join(path.dirname(DATA_FILE), 'image-cache');
// Grounded calls per search area per research run (see planFacets). The first
// area also always gets the once-only regional facet on top.
const FACET_BUDGET = 7;

const DEFAULT_DATA = {
  // Florianópolis, SC — IBGE municipio id 4205407.
  pinnedCities: [{ id: 4205407, nome: 'Florianópolis', uf: 'SC' }],
  events: [],
  lastResearch: null,
  myEvents: [],
  manualEvents: [],
  // Cache of AI-generated per-event notes (see ai/eventNote.js), keyed by event
  // id — generated lazily on first request, not regenerated afterward.
  aiNotes: {},
  // App-level settings entered in-app (Settings screen): an optional fallback
  // Gemini API key (GEMINI_API_KEY in server/.env takes priority — see
  // resolveGeminiKey), the optional Google Cloud project id it belongs to
  // (used only to build direct "fix this" links when a test call fails —
  // never sent to Gemini), and the user's own stated event preferences
  // (folded into every gemini-search prompt — see geminiClient.js's
  // buildUserPrompt).
  settings: { geminiApiKey: null, geminiProjectId: null, searchEngine: 'both', preferences: { likes: '', dislikes: '' } },
  // The self-improvement log: one snapshot entry per save / vou / fui / rating /
  // dismiss (see ranking/learning.js). All taste knowledge is derived from it.
  feedback: [],
  // manualTagBias: the user's own +/- nudges per tag (Settings). learned: the
  // reflection summary (ai/reflect.js), editable in Settings; feedbackCount is
  // the feedback length at the last reflection.
  learning: { manualTagBias: {}, learned: { likes: '', dislikes: '', updatedAt: null, feedbackCount: 0 } },
  // AI illustrations generated so far, keyed by event id → { file, createdAt }.
  illustrations: {},
};

const VALID_STATUSES = ['interested', 'going', 'visited', 'dismissed'];
// Mirrors the frontend's CATEGORY_META keys — an unknown category would make
// the UI's category lookup crash, so manual events are coerced to 'other'.
const VALID_CATEGORIES = [
  'sports', 'music', 'theater', 'comedy', 'professional', 'government',
  'culture', 'tour', 'workshop', 'gastronomy', 'other',
];

// The same real event often comes back more than once: from two facets with
// different wording, from gemini-search and curated, or with times that differ
// by a few hours. sameEvent() (sources/eventMatch.js) treats two dated events
// as one when they're on the same Brazilian calendar day (or < 12 h apart
// across midnight) and either the titles agree or they're at the same venue
// with the same specific act. Undated events only match by exact title.
// The two AI searches rank the same, so between them the one with a real link wins.
const SOURCE_PRIORITY = ['gemini-search', 'curated', 'manual'];
function sourcePriority(source) {
  const idx = SOURCE_PRIORITY.indexOf(source === 'openai-search' ? 'gemini-search' : source);
  return idx === -1 ? SOURCE_PRIORITY.length : idx;
}
// Within a duplicate group: preferred source first, then an event with a real
// page link over a Google-search fallback, then the more detailed description.
function preferredEvent(a, b) {
  const byPriority = sourcePriority(a.source) - sourcePriority(b.source);
  if (byPriority !== 0) return byPriority < 0 ? a : b;
  const fallback = (e) => (typeof e.url === 'string' && e.url.startsWith('https://www.google.com/search') ? 1 : 0);
  if (fallback(a) !== fallback(b)) return fallback(a) < fallback(b) ? a : b;
  return (b.description || '').length > (a.description || '').length ? b : a;
}
function dedupeAcrossSources(events) {
  // Each group remembers every member, so a third wording can match any of the
  // earlier two, not just whichever one currently wins the group.
  const groups = [];
  for (const e of events) {
    const dated = Boolean(e.startDate);
    const group = groups.find((g) =>
      g.members.some((k) =>
        // Undated events only ever match by exact title — without a day to
        // anchor on, fuzzy matching would merge distinct recurring activities.
        dated !== Boolean(k.startDate)
          ? false
          : dated
            ? sameEvent(k, e)
            : normalizeTitleForDedup(k.title) === normalizeTitleForDedup(e.title)
      )
    );
    if (!group) groups.push({ best: e, members: [e] });
    else {
      group.members.push(e);
      group.best = preferredEvent(group.best, e);
    }
  }
  // The copy that wins may be the one without a photo — take one from the others.
  return groups.map(({ best, members }) => {
    if (best.imageUrl) return best;
    const withImage = members.find((m) => m.imageUrl);
    return withImage
      ? { ...best, imageUrl: withImage.imageUrl, imageSource: withImage.imageSource, imageCredit: withImage.imageCredit }
      : best;
  });
}

// A missing data.json (fresh checkout — the file is gitignored) just starts
// from DEFAULT_DATA; the first mutating request then creates it.
// Gemini ids hash title + exact start time, and the model often reports a
// slightly different time for the same event run to run — which used to give it
// a new id, orphaning its saved status (myEvents) and AI note (aiNotes). An event
// matching a known one by normalized title + calendar day keeps the known id.
function adoptKnownIds(events, known) {
  const keyOf = (e) => `${normalizeTitleForDedup(e.title || '')}|${localDay(e.startDate)}`;
  const knownIds = new Map();
  for (const k of known) {
    if (k && k.id && k.title && !knownIds.has(keyOf(k))) knownIds.set(keyOf(k), k.id);
  }
  const used = new Set();
  return events.map((e) => {
    const id = knownIds.get(keyOf(e));
    if (!id || id === e.id || used.has(id)) {
      used.add(e.id);
      return e;
    }
    used.add(id);
    return { ...e, id };
  });
}

function loadData() {
  let parsed = {};
  if (fs.existsSync(DATA_FILE)) {
    try {
      parsed = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8')) || {};
    } catch (e) {
      // Keep the unreadable file instead of letting the next saveData() silently
      // overwrite saved events and settings with an empty default.
      const backup = `${DATA_FILE}.corrupt-${Date.now()}`;
      try {
        fs.copyFileSync(DATA_FILE, backup);
      } catch {
        // best effort — still start fresh below
      }
      console.error(`Failed to read data.json (${e.message}), backed up to ${backup}, starting fresh`);
      parsed = {};
    }
  }
  // Only known keys survive (unknown ones, e.g. the retired instagramHandles,
  // are dropped on the next save), and defaults are cloned so mutating the
  // loaded data can never alter DEFAULT_DATA itself.
  const defaults = structuredClone(DEFAULT_DATA);
  const merged = Object.fromEntries(Object.keys(defaults).map((k) => [k, parsed[k] ?? defaults[k]]));
  merged.pinnedCities = Array.isArray(merged.pinnedCities) ? merged.pinnedCities : defaults.pinnedCities;
  merged.events = Array.isArray(merged.events) ? merged.events : [];
  // Migration: pre-status myEvents records default to 'interested' (today's
  // equivalent of the old binary "saved" state).
  merged.myEvents = (Array.isArray(merged.myEvents) ? merged.myEvents : []).map((e) => ({ status: 'interested', ...e }));
  merged.manualEvents = Array.isArray(merged.manualEvents) ? merged.manualEvents : [];
  merged.feedback = Array.isArray(merged.feedback) ? merged.feedback : [];
  const learning = merged.learning && typeof merged.learning === 'object' ? merged.learning : {};
  merged.learning = {
    manualTagBias: learning.manualTagBias && typeof learning.manualTagBias === 'object' ? learning.manualTagBias : {},
    learned: { ...defaults.learning.learned, ...(learning.learned || {}) },
  };
  merged.illustrations = merged.illustrations && typeof merged.illustrations === 'object' ? merged.illustrations : {};
  const settings = merged.settings || {};
  merged.settings = Object.fromEntries(
    Object.keys(defaults.settings).map((k) => [k, settings[k] ?? defaults.settings[k]])
  );
  return merged;
}

// Only the last 4 characters ever leave the server — enough to tell two keys
// apart in the Settings screen, useless to anyone reading the response.
function maskApiKey(key) {
  if (!key) return null;
  if (key.length <= 8) return '••••';
  return `••••${key.slice(-4)}`;
}

// GEMINI_API_KEY from server/.env wins; the key entered in the Settings screen
// is only a fallback for setups without a .env.
function resolveGeminiKey() {
  if (process.env.GEMINI_API_KEY) return { key: process.env.GEMINI_API_KEY, source: 'env' };
  if (data.settings?.geminiApiKey) return { key: data.settings.geminiApiKey, source: 'settings' };
  return { key: null, source: null };
}

function saveData(data) {
  const tmp = DATA_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
  fs.renameSync(tmp, DATA_FILE);
}

let data = loadData();

function currentLearning() {
  return learningLib.computeLearning(data.feedback, data.learning);
}

function illustrationUrl(id) {
  const ill = data.illustrations[id];
  return ill?.file ? `/api/images/${ill.file}` : undefined;
}

// Every event list the frontend gets is scored against the current learning
// state, so feedback re-ranks immediately without a new search.
function scored(events, learning = currentLearning()) {
  return rankEvents(events, learning, FACETS_BY_ID).map((e) => {
    const url = illustrationUrl(e.id);
    return url ? { ...e, illustrationUrl: url } : e;
  });
}

function allEvents() {
  return scored([...data.manualEvents, ...data.events]);
}

app.use(refuseRebinding);
app.use(
  cors({
    origin(origin, cb) {
      if (!origin || ALLOWED_ORIGINS.includes(origin)) return cb(null, true);
      cb(null, false);
    },
  })
);
// cors() only omits the CORS headers for a disallowed origin — the request itself
// would still run. Reject it outright so a random website can't trigger paid
// research runs or overwrite settings with a "simple" cross-origin POST.
app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (origin && !ALLOWED_ORIGINS.includes(origin)) {
    return res.status(403).json({ error: 'origem não permitida' });
  }
  next();
});
app.use(express.json({ limit: '2mb' }));

function isHttpUrl(value) {
  if (typeof value !== 'string') return false;
  try {
    const { protocol } = new URL(value);
    return protocol === 'http:' || protocol === 'https:';
  } catch {
    return false;
  }
}

// ---- Cities ----

app.get('/api/cities', (req, res) => {
  res.json(data.pinnedCities);
});

app.post('/api/cities', (req, res) => {
  const { id, nome, uf } = req.body || {};
  if (!Number.isInteger(id) || typeof nome !== 'string' || !nome.trim() || typeof uf !== 'string' || !/^[A-Z]{2}$/.test(uf)) {
    return res.status(400).json({ error: 'id (inteiro), nome e uf (2 letras) são obrigatórios' });
  }
  if (!data.pinnedCities.some((c) => c.id === id)) {
    data.pinnedCities.push({ id, nome, uf });
    saveData(data);
  }
  res.json(data.pinnedCities);
});

app.delete('/api/cities/:id', (req, res) => {
  const id = Number(req.params.id);
  data.pinnedCities = data.pinnedCities.filter((c) => c.id !== id);
  // An area's events stay while any of its cities is still pinned.
  const pinned = new Set(data.pinnedCities.map((c) => c.id));
  data.events = data.events.filter((e) =>
    Array.isArray(e.areaCityIds) ? e.areaCityIds.some((c) => pinned.has(c)) : e.cityId !== id
  );
  saveData(data);
  res.json(data.pinnedCities);
});

// ---- Research ----

let researchInFlight = null;
let lastResearchStartedAt = 0;

app.post('/api/research', async (req, res) => {
  if (data.pinnedCities.length === 0) {
    return res.json({ events: [], sourceStatus: [], lastResearch: data.lastResearch });
  }
  // Every run costs several paid Gemini grounded calls per city — never run two
  // at once, and don't allow re-running within a short cooldown.
  if (researchInFlight) {
    return res.status(409).json({ error: 'Uma pesquisa já está em andamento.' });
  }
  const sinceLast = Date.now() - lastResearchStartedAt;
  if (sinceLast < RESEARCH_COOLDOWN_MS) {
    const wait = Math.ceil((RESEARCH_COOLDOWN_MS - sinceLast) / 1000);
    return res.status(429).json({ error: `Aguarde ${wait}s antes de pesquisar novamente.` });
  }
  lastResearchStartedAt = Date.now();
  researchInFlight = runResearch();
  try {
    res.json(await researchInFlight);
  } catch (err) {
    res.status(500).json({ error: err.message });
  } finally {
    researchInFlight = null;
  }
});

// Which facets each area searches this run. The first area also gets the
// regional ("vale a viagem", ~150 km) facet — its radius covers the others.
function facetPlanFor(areaIndex, learning) {
  const pool = SEARCH_FACETS.filter((f) => !f.once || areaIndex === 0).map((f) => (f.once ? { ...f, always: true } : f));
  return learningLib.planFacets(pool, learning.facetStats, { budget: FACET_BUDGET + (areaIndex === 0 ? 1 : 0) }).map((f) => f.id);
}

async function runResearch() {
  const geminiApiKey = resolveGeminiKey().key;
  // OpenAI only joins in when ai-server is up and has a key; picking it alone without one
  // falls back to Gemini instead of finding nothing.
  const engine = data.settings.searchEngine;
  const openai = engine !== 'gemini' && (await aiServer.status()).configured;
  const useGemini = engine !== 'openai' || !openai;
  if (await ensureRegionInfo(data.pinnedCities)) saveData(data);
  const areas = groupIntoAreas(data.pinnedCities);
  const learning = currentLearning();
  const tasteBrief = buildTasteBrief({ preferences: data.settings.preferences, learned: data.learning.learned, learning });

  const perArea = await Promise.all(
    areas.map(async (area, i) => {
      const facets = facetPlanFor(i, learning);
      const { events, sourceStatus } = await researchArea(area, { geminiApiKey, tasteBrief, memory: learning.memory, facets, useGemini, openaiCalls: openai ? callsFor(i, areas.length, !useGemini || !geminiApiKey) : 0 });
      const tagged = events.map((e) => ({ ...e, cityId: area.primary.id, areaCityIds: area.cityIds, cityLabel: `${e.city}, ${e.uf}` }));
      return { area, events: tagged, sourceStatus };
    })
  );

  // The same event can come back for two areas (the regional facet overlaps
  // the other areas). Dedupe by id, keeping the first occurrence.
  const seen = new Set();
  const byId = perArea.flatMap((r) => r.events).filter((e) => {
    if (seen.has(e.id)) return false;
    seen.add(e.id);
    return true;
  });
  // A second pass for the same real event under different ids/wording — see
  // dedupeAcrossSources above. An area whose cities were all unpinned while the
  // (slow) research was running must not have its events written back. Past
  // events are dropped too.
  const stillPinned = new Set(data.pinnedCities.map((c) => c.id));
  const cutoff = Date.now() - 24 * 60 * 60 * 1000;
  const previous = new Map([...data.events, ...data.myEvents].map((e) => [e.id, e]));
  let fresh = adoptKnownIds(
    dedupeAcrossSources(byId).filter(
      (e) => e.areaCityIds.some((c) => stillPinned.has(c)) && (!e.startDate || new Date(e.startDate).getTime() >= cutoff)
    ),
    [...data.myEvents, ...data.events]
  ).map((e) => {
    // A known event keeps the real photo found last time — no need to fetch
    // again — and a link found last time to be some other event's page stays
    // replaced even when the model hands back the same bad link.
    const prev = previous.get(e.id);
    let out = e;
    if (prev?.brokenUrl && prev.brokenUrl === e.url) out = { ...out, url: prev.url, brokenUrl: prev.brokenUrl };
    if (prev?.imageUrl && !e.imageUrl) {
      out = { ...out, imageUrl: prev.imageUrl, imageSource: prev.imageSource, imageCredit: prev.imageCredit };
    }
    return out;
  });

  // Photos and curation are independent — run them side by side.
  const [, curation] = await Promise.all([
    images.enrichWithImages(fresh),
    curate.curateEvents(fresh, {
      apiKey: geminiApiKey,
      tasteBrief,
      callJson: openai && (!useGemini || !geminiApiKey) ? (input) => aiServer.completeJson({ label: 'events.curate', input, maxOutputTokens: 12000 }) : undefined,
    }),
  ]);
  fresh = curate.applyCuration(fresh, curation.byId);

  data.events = fresh;
  data.lastResearch = new Date().toISOString();
  saveData(data);

  const sourceStatus = perArea.map((r) => ({ city: r.area.label, sources: r.sourceStatus }));
  return { events: allEvents(), sourceStatus, lastResearch: data.lastResearch };
}

app.get('/api/events', (req, res) => {
  res.json({ events: allEvents(), lastResearch: data.lastResearch });
});

// ---- My events (status lifecycle: interested / going / visited / dismissed) ----

app.get('/api/my-events', (req, res) => {
  res.json(data.myEvents);
});

// ---- Feedback → learning ----

const DISMISS_REASONS = learningLib.DISMISS_REASONS;

function recordFeedback(entries) {
  if (entries.length === 0) return;
  data.feedback = learningLib.appendFeedback(data.feedback, entries);
  maybeReflect();
}

// Undoing an action (restoring a dismissed event, un-saving, changing a
// rating) removes the entries it created instead of adding a counter-signal —
// usually it was a mis-click, not new information.
function forgetFeedback(eventId, actions) {
  data.feedback = data.feedback.filter((f) => !(f.eventId === eventId && actions.includes(f.action)));
}

let reflectionInFlight = null;
function runReflection() {
  const apiKey = resolveGeminiKey().key;
  if (!apiKey) return Promise.reject(new GeminiNotConfiguredError('Chave da Gemini API não configurada'));
  if (!reflectionInFlight) {
    const count = data.feedback.length;
    reflectionInFlight = reflect
      .reflectOnFeedback(data.feedback, { apiKey, preferences: data.settings.preferences, previous: data.learning.learned })
      .then((learned) => {
        data.learning.learned = { ...learned, updatedAt: new Date().toISOString(), feedbackCount: count };
        saveData(data);
        return data.learning.learned;
      })
      .finally(() => {
        reflectionInFlight = null;
      });
  }
  return reflectionInFlight;
}

// Every REFLECT_EVERY new entries, re-summarise in the background.
function maybeReflect() {
  const since = data.feedback.length - (data.learning.learned.feedbackCount || 0);
  if (since < reflect.REFLECT_EVERY || !resolveGeminiKey().key) return;
  runReflection().catch((err) => console.error(`reflection failed: ${err.message}`));
}

app.post('/api/my-events', (req, res) => {
  const event = req.body;
  if (!event || typeof event.id !== 'string' || typeof event.title !== 'string' || !isHttpUrl(event.url)) {
    return res.status(400).json({ error: 'evento inválido' });
  }
  if (event.status !== undefined && !VALID_STATUSES.includes(event.status)) {
    return res.status(400).json({ error: `status inválido, use um de: ${VALID_STATUSES.join(', ')}` });
  }
  const { reason, status: requested, ...fields } = event;
  // Shown as links and pictures: anything but a web address (javascript:, data:) is dropped.
  for (const key of ['venueUrl', 'imageUrl', 'imageCredit']) if (fields[key] !== undefined && !isHttpUrl(fields[key])) delete fields[key];
  if (reason !== undefined && !DISMISS_REASONS.includes(reason)) {
    return res.status(400).json({ error: `motivo inválido, use um de: ${DISMISS_REASONS.join(', ')}` });
  }
  const now = new Date();
  const existing = data.myEvents.find((e) => e.id === event.id);
  const previousStatus = existing?.status;
  const status = requested ?? existing?.status ?? 'interested';
  if (existing) {
    existing.status = status;
    existing.statusUpdatedAt = now.toISOString();
    if (status === 'dismissed') existing.dismissReason = reason;
  } else {
    data.myEvents.push({
      ...fields,
      status,
      dismissReason: status === 'dismissed' ? reason : undefined,
      savedAt: now.toISOString(),
      statusUpdatedAt: now.toISOString(),
    });
  }
  if (previousStatus === 'dismissed' && status !== 'dismissed') forgetFeedback(event.id, ['dismissed']);
  recordFeedback(learningLib.entriesForStatusChange(existing || event, previousStatus, status, { reason, now }));
  saveData(data);
  res.json(data.myEvents);
});

app.patch('/api/my-events/:id/status', (req, res) => {
  const { status, reason } = req.body || {};
  if (!VALID_STATUSES.includes(status)) {
    return res.status(400).json({ error: `status inválido, use um de: ${VALID_STATUSES.join(', ')}` });
  }
  if (reason !== undefined && !DISMISS_REASONS.includes(reason)) {
    return res.status(400).json({ error: `motivo inválido, use um de: ${DISMISS_REASONS.join(', ')}` });
  }
  const existing = data.myEvents.find((e) => e.id === req.params.id);
  if (!existing) return res.status(404).json({ error: 'evento não encontrado' });
  const previousStatus = existing.status;
  existing.status = status;
  existing.statusUpdatedAt = new Date().toISOString();
  if (status === 'dismissed') existing.dismissReason = reason;
  if (previousStatus === 'dismissed' && status !== 'dismissed') forgetFeedback(existing.id, ['dismissed']);
  recordFeedback(learningLib.entriesForStatusChange(existing, previousStatus, status, { reason }));
  saveData(data);
  res.json(data.myEvents);
});

// "Gostou?" after an event the user went to — the strongest taste signal.
// liked: true | false, or null to clear the rating.
app.post('/api/my-events/:id/rating', (req, res) => {
  const { liked } = req.body || {};
  if (liked !== true && liked !== false && liked !== null) {
    return res.status(400).json({ error: 'liked deve ser true, false ou null' });
  }
  const existing = data.myEvents.find((e) => e.id === req.params.id);
  if (!existing) return res.status(404).json({ error: 'evento não encontrado' });
  forgetFeedback(existing.id, ['liked', 'disliked']);
  existing.rating = liked === null ? undefined : liked ? 'liked' : 'disliked';
  if (liked !== null) recordFeedback([learningLib.feedbackEntry(existing, liked ? 'liked' : 'disliked')]);
  saveData(data);
  res.json(data.myEvents);
});

app.delete('/api/my-events/:id', (req, res) => {
  const existing = data.myEvents.find((e) => e.id === req.params.id);
  // Un-saving an "interested" event undoes the save signal. Deleting a
  // dismissed one (the trash icon) keeps the dismissal — that was deliberate.
  if (existing?.status === 'interested') forgetFeedback(existing.id, ['save']);
  data.myEvents = data.myEvents.filter((e) => e.id !== req.params.id);
  saveData(data);
  res.json(data.myEvents);
});

// ---- Learned profile ("O que aprendi sobre você" in Settings) ----

function profileResponse() {
  const learning = currentLearning();
  const bias = data.learning.manualTagBias;
  return {
    preferences: data.settings.preferences,
    learned: data.learning.learned,
    tagWeights: Object.entries(learning.tagWeights)
      .map(([tag, weight]) => ({ tag, weight, seed: SEED_TAG_WEIGHTS[tag] ?? 0, bias: Number(bias[tag]) || 0 }))
      .sort((a, b) => b.weight - a.weight),
    facets: SEARCH_FACETS.map((f) => ({
      id: f.id,
      label: f.label,
      prior: f.prior,
      utility: Math.round(learningLib.facetUtility(f, learning.facetStats) * 100) / 100,
      positive: Math.round((learning.facetStats[f.id]?.pos || 0) * 10) / 10,
      negative: Math.round((learning.facetStats[f.id]?.neg || 0) * 10) / 10,
    })).sort((a, b) => b.utility - a.utility),
    distanceToleranceKm: learning.distanceToleranceKm,
    feedbackCount: learning.feedbackCount,
    memory: learning.memory,
    reflectEvery: reflect.REFLECT_EVERY,
  };
}

app.get('/api/profile', (req, res) => {
  res.json(profileResponse());
});

// Manual nudge of one tag: delta ±1 per click, the bias itself kept within ±3.
app.post('/api/profile/tag', (req, res) => {
  const { tag, delta } = req.body || {};
  if (!TAG_SET.has(tag) || typeof delta !== 'number' || !Number.isFinite(delta) || Math.abs(delta) > 3) {
    return res.status(400).json({ error: 'tag inválida ou delta fora de -3..3' });
  }
  const bias = data.learning.manualTagBias;
  const next = Math.max(-3, Math.min(3, (Number(bias[tag]) || 0) + delta));
  if (next === 0) delete bias[tag];
  else bias[tag] = next;
  saveData(data);
  res.json(profileResponse());
});

app.put('/api/profile/learned', (req, res) => {
  const { likes, dislikes } = req.body || {};
  if (typeof likes !== 'string' || typeof dislikes !== 'string') {
    return res.status(400).json({ error: 'likes e dislikes (texto) são obrigatórios' });
  }
  data.learning.learned = {
    ...data.learning.learned,
    likes: likes.trim().slice(0, 600),
    dislikes: dislikes.trim().slice(0, 600),
    updatedAt: new Date().toISOString(),
  };
  saveData(data);
  res.json(profileResponse());
});

app.post('/api/profile/reflect', async (req, res) => {
  try {
    await runReflection();
    res.json(profileResponse());
  } catch (err) {
    if (err instanceof GeminiNotConfiguredError) return res.status(503).json({ error: 'GEMINI_NOT_CONFIGURED' });
    res.status(502).json({ error: err.message });
  }
});

// Forget everything learned (feedback log, reflection, manual nudges). Saved
// events and their statuses stay.
app.delete('/api/profile/learning', (req, res) => {
  data.feedback = [];
  data.learning = structuredClone(DEFAULT_DATA.learning);
  saveData(data);
  res.json(profileResponse());
});

// ---- Manual events (quick-add for anything found outside the app's sources) ----

app.post('/api/manual-events', (req, res) => {
  const body = req.body || {};
  if (typeof body.title !== 'string' || !body.title.trim() || !isHttpUrl(body.url)) {
    return res.status(400).json({ error: 'title e url (http/https) são obrigatórios' });
  }
  const fallbackCity = data.pinnedCities[0] || { nome: '', uf: '' };
  const event = {
    id: `manual-${crypto.randomUUID()}`,
    source: 'manual',
    kind: body.kind === 'activity' ? 'activity' : 'event',
    title: body.title,
    url: body.url,
    description: body.description || undefined,
    venue: body.venue || undefined,
    city: body.city || fallbackCity.nome,
    uf: body.uf || fallbackCity.uf,
    dateLabel: body.dateLabel || '',
    startDate: body.startDate || null,
    category: VALID_CATEGORIES.includes(body.category) ? body.category : 'other',
    fetchedAt: new Date().toISOString(),
  };
  data.manualEvents.push(event);
  saveData(data);
  res.json(event);
});

app.delete('/api/manual-events/:id', (req, res) => {
  data.manualEvents = data.manualEvents.filter((e) => e.id !== req.params.id);
  saveData(data);
  res.json(data.manualEvents);
});

// ---- Settings (Gemini API key + optional project id, entered in-app rather than via .env) ----

// Never includes the raw key — only whether one is active, where it comes
// from, and a masked preview.
function settingsResponse() {
  const { key, source } = resolveGeminiKey();
  return {
    geminiApiKeySet: !!key,
    geminiApiKeySource: source,
    geminiApiKeyPreview: maskApiKey(key),
    geminiProjectId: data.settings?.geminiProjectId || null,
    searchEngine: data.settings?.searchEngine || 'both',
    preferences: data.settings?.preferences || { likes: '', dislikes: '' },
  };
}

// Runs a real (cheap, tiny) grounded call against Gemini and classifies the
// outcome into something actionable — used both right after Save and from a
// standalone "Testar novamente" button, since some failures (e.g. billing not
// yet linked) are only fixed outside the app and need re-checking later.
async function runGeminiTest() {
  const apiKey = resolveGeminiKey().key;
  if (!apiKey) return { ok: false, message: 'Nenhuma chave configurada.', links: [] };
  try {
    await testGeminiAccess(apiKey);
    return { ok: true, message: 'Chave válida — busca no Google (grounding) funcionando.', links: [] };
  } catch (err) {
    if (err instanceof GeminiNotConfiguredError) {
      return { ok: false, message: 'Nenhuma chave configurada.', links: [] };
    }
    const classified = classifyGeminiError(err, data.settings?.geminiProjectId);
    return { ok: false, message: classified.message, links: classified.links };
  }
}

const SEARCH_ENGINES = ['both', 'gemini', 'openai'];

app.get('/api/settings', async (req, res) => {
  res.json({ ...settingsResponse(), openaiConfigured: (await aiServer.status()).configured });
});

app.post('/api/settings', async (req, res) => {
  const { geminiApiKey, geminiProjectId, preferences, searchEngine } = req.body || {};
  // Validate before touching anything: a throw inside this async handler is
  // not caught by Express 4 and would leave the request hanging.
  if (preferences !== undefined && (typeof preferences !== 'object' || preferences === null || Array.isArray(preferences))) {
    return res.status(400).json({ error: 'preferences deve ser um objeto { likes, dislikes }' });
  }
  if (searchEngine !== undefined && !SEARCH_ENGINES.includes(searchEngine)) {
    return res.status(400).json({ error: `searchEngine deve ser ${SEARCH_ENGINES.join(', ')}` });
  }
  // Only re-test when the key itself changed — testing on every save (e.g.
  // just tweaking preferences or the project id, neither of which affects
  // whether the key works) would waste a real API call for no reason.
  let shouldTest = false;
  if (geminiApiKey !== undefined) {
    if (typeof geminiApiKey !== 'string' || !geminiApiKey.trim()) {
      return res.status(400).json({ error: 'geminiApiKey é obrigatória' });
    }
    data.settings.geminiApiKey = geminiApiKey.trim();
    shouldTest = true;
  }
  if (searchEngine !== undefined) data.settings.searchEngine = searchEngine;
  if (geminiProjectId !== undefined) {
    data.settings.geminiProjectId = typeof geminiProjectId === 'string' && geminiProjectId.trim() ? geminiProjectId.trim() : null;
  }
  if (preferences !== undefined) {
    const current = data.settings.preferences || { likes: '', dislikes: '' };
    data.settings.preferences = {
      likes: typeof preferences.likes === 'string' ? preferences.likes.trim() : current.likes,
      dislikes: typeof preferences.dislikes === 'string' ? preferences.dislikes.trim() : current.dislikes,
    };
  }
  saveData(data);
  const test = shouldTest ? await runGeminiTest() : null;
  res.json({ ...settingsResponse(), test });
});

app.post('/api/settings/test', async (req, res) => {
  res.json({ ...settingsResponse(), test: await runGeminiTest() });
});

app.delete('/api/settings/gemini-api-key', (req, res) => {
  data.settings.geminiApiKey = null;
  saveData(data);
  res.json(settingsResponse());
});

// ---- AI illustrations (lazy, capped, cached — see images/illustrate.js) ----

const illustrationsInFlight = new Map();

app.post('/api/events/:id/illustration', async (req, res) => {
  const id = req.params.id;
  const existing = illustrationUrl(id);
  if (existing && fs.existsSync(path.join(IMAGE_CACHE_DIR, data.illustrations[id].file))) return res.json({ url: existing });

  const event = findEventById(id);
  if (!event) return res.status(404).json({ error: 'evento não encontrado' });
  const apiKey = resolveGeminiKey().key;
  if (!apiKey) return res.status(503).json({ error: 'GEMINI_NOT_CONFIGURED' });

  try {
    if (!illustrationsInFlight.has(id)) {
      if (illustrate.countToday(data.illustrations) >= illustrate.DAILY_CAP) {
        return res.status(429).json({ error: 'DAILY_CAP' });
      }
      illustrationsInFlight.set(
        id,
        illustrate
          .createIllustration(event, { apiKey, cacheDir: IMAGE_CACHE_DIR })
          .then((file) => {
            data.illustrations[id] = { file, createdAt: new Date().toISOString() };
            saveData(data);
            return illustrationUrl(id);
          })
          .finally(() => illustrationsInFlight.delete(id))
      );
    }
    res.json({ url: await illustrationsInFlight.get(id) });
  } catch (err) {
    res.status(502).json({ error: err.message });
  }
});

app.get('/api/images/:file', (req, res) => {
  const file = req.params.file;
  if (!illustrate.FILE_RE.test(file)) return res.status(400).end();
  const full = path.join(IMAGE_CACHE_DIR, file);
  if (!fs.existsSync(full)) return res.status(404).end();
  res.set('cache-control', 'public, max-age=31536000, immutable');
  res.sendFile(full);
});

// ---- AI event notes (short, personalized, in Ukrainian — see ai/eventNote.js) ----

function findEventById(id) {
  return (
    data.manualEvents.find((e) => e.id === id) ||
    data.events.find((e) => e.id === id) ||
    data.myEvents.find((e) => e.id === id)
  );
}

// In-flight generations keyed by event id, so concurrent requests for the same
// card (StrictMode double-mount, two tabs) share one Claude call.
const aiNotesInFlight = new Map();

app.get('/api/events/:id/ai-note', async (req, res) => {
  const id = req.params.id;
  const cached = data.aiNotes[id];
  if (cached) return res.json(cached);

  const event = findEventById(id);
  if (!event) return res.status(404).json({ error: 'evento não encontrado' });

  try {
    if (!aiNotesInFlight.has(id)) {
      aiNotesInFlight.set(
        id,
        generateEventAiNote(event, data.myEvents)
          .then((note) => {
            data.aiNotes[id] = { ...note, generatedAt: new Date().toISOString() };
            saveData(data);
            return data.aiNotes[id];
          })
          .finally(() => aiNotesInFlight.delete(id))
      );
    }
    res.json(await aiNotesInFlight.get(id));
  } catch (err) {
    if (err instanceof AiNotConfiguredError) {
      return res.status(503).json({ error: 'AI_NOT_CONFIGURED' });
    }
    res.status(502).json({ error: err.message });
  }
});

// ---- Static frontend (production build) ----
const distDir = path.join(__dirname, '..', 'dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get('*', (req, res) => res.sendFile(path.join(distDir, 'index.html')));
}

if (require.main === module) {
  app.listen(PORT, HOST, () => {
    console.log(`Event Scout API → http://${HOST}:${PORT}`);
    console.log(`Data file       → ${DATA_FILE}`);
  });
}

module.exports = app;
module.exports.adoptKnownIds = adoptKnownIds;
module.exports.dedupeAcrossSources = dedupeAcrossSources;
