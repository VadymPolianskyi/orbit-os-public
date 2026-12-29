const path = require('path');
// Explicit path so server/.env is found whatever the cwd. Skipped under tests so
// a developer's real key never leaks into (or changes) the test suite.
if (process.env.NODE_ENV !== 'test') require('dotenv').config({ path: path.join(__dirname, '.env'), quiet: true });
const fs = require('fs');
const crypto = require('crypto');
const express = require('express');
const { refuseRebinding } = require('./localRequest');
const cors = require('cors');
const JSZip = require('jszip');
const { createStore } = require('./store');
const { createWorker, mimeOf } = require('./worker');
const gemini = require('./ai/gemini');
const labs = require('./labs/readLab');

const PORT = process.env.PORT || 8748;
// Loopback only: this API holds health data and spends a paid Gemini key.
const HOST = process.env.HOST || '127.0.0.1';
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || 'http://localhost:5180,http://127.0.0.1:5180,http://localhost:5176,http://127.0.0.1:5176')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);
const DATA_FILE = process.env.DATA_FILE || path.join(__dirname, 'data.json');
const TRASH_DAYS = 30;
const MAX_FILE_BYTES = 25 * 1024 * 1024;

const store = createStore(DATA_FILE);
const worker = createWorker({ store, gapMs: process.env.NODE_ENV === 'test' ? 0 : undefined });

const app = express();
app.disable('x-powered-by');
app.use(refuseRebinding);
app.use((req, res, next) => {
  res.set('X-Content-Type-Options', 'nosniff'); // a stored file is only ever what its type says
  next();
});
app.use(
  cors({
    origin(origin, cb) {
      if (!origin || ALLOWED_ORIGINS.includes(origin)) return cb(null, true);
      cb(Object.assign(new Error('Origin not allowed'), { status: 403 }));
    },
  })
);
app.use(express.json({ limit: '80mb' }));

const newId = () => crypto.randomUUID().replace(/-/g, '').slice(0, 12);
const nowIso = () => new Date().toISOString();
const DATE_RE = /^\d{4}-\d{2}(-\d{2})?$/;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

function bad(message, status = 400) {
  return Object.assign(new Error(message), { status });
}
function pick(obj, keys) {
  return Object.fromEntries(keys.filter((k) => obj[k] !== undefined).map((k) => [k, obj[k]]));
}
function findOr404(list, id, what) {
  const item = list.find((x) => x.id === id);
  if (!item) throw bad(`${what} not found`, 404);
  return item;
}
const safeName = (name) => String(name || 'file').replace(/[^\w.\- ]+/g, '_').slice(0, 80);
// Express 4 doesn't forward rejected promises to the error handler.
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const kickWorker = () => {
  worker.kick().catch((err) => console.error('[saude] worker error', err));
};

// ── state ───────────────────────────────────────────────────────────────────

function aiInfo() {
  const usage = store.get().aiUsage;
  const month = nowIso().slice(0, 7);
  const thisMonth = usage.filter((u) => u.at.startsWith(month));
  const { key, source } = gemini.resolveKey();
  return {
    ...worker.status(),
    hasKey: Boolean(key),
    keySource: source,
    model: gemini.MODEL,
    callsThisMonth: thisMonth.length,
    tokensThisMonth: thisMonth.reduce((s, u) => s + u.inputTokens + u.outputTokens, 0),
  };
}

app.get('/api/health', (req, res) => res.json({ ok: true }));

app.get('/api/state', (req, res) => {
  const { aiUsage, ...data } = store.get();
  void aiUsage;
  res.json({ rev: store.rev(), data, ai: aiInfo() });
});

// Server-sent events: one "change" per write so every open tab refetches.
app.get('/api/events', (req, res) => {
  res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
  res.flushHeaders();
  res.write(`event: hello\ndata: ${store.rev()}\n\n`);
  const off = store.subscribe((rev) => res.write(`event: change\ndata: ${rev}\n\n`));
  const ping = setInterval(() => res.write(': ping\n\n'), 25000);
  req.on('close', () => {
    off();
    clearInterval(ping);
  });
});

// ── medicines ───────────────────────────────────────────────────────────────

function validPackage(body) {
  if (!body || !DATE_RE.test(body.expiresOn || '')) throw bad('expiresOn must be YYYY-MM or YYYY-MM-DD');
  if (body.openedAt != null && !DAY_RE.test(body.openedAt)) throw bad('openedAt must be YYYY-MM-DD');
  if (body.quantity != null && !(Number.isFinite(body.quantity) && body.quantity >= 0)) throw bad('quantity must be a number ≥ 0');
  return pick(body, ['expiresOn', 'openedAt', 'quantity', 'location', 'note']);
}

app.post('/api/medicines', (req, res) => {
  const body = req.body || {};
  const name = String(body.name || '').trim();
  if (!name) throw bad('name is required');
  const pkg = body.package ? validPackage(body.package) : null;
  const { settings } = store.get();
  const queue = body.classify ?? settings.autoClassifyOnAdd;
  const med = {
    id: newId(),
    name,
    ...pick(body, ['form', 'hintIngredients']),
    photoIds: Array.isArray(body.photoIds) ? body.photoIds.filter((x) => typeof x === 'string') : [],
    status: 'none',
    createdAt: nowIso(),
    ...(queue ? { aiState: 'queued', aiQueuedAt: nowIso() } : {}),
  };
  const created = store.update((d) => {
    d.medicines.push(med);
    let p = null;
    if (pkg) {
      p = { id: newId(), medicineId: med.id, addedAt: nowIso(), ...pkg };
      d.packages.push(p);
    }
    return { medicine: med, package: p };
  });
  if (queue) kickWorker();
  res.status(201).json(created);
});

app.patch('/api/medicines/:id', (req, res) => {
  const body = req.body || {};
  const updated = store.update((d) => {
    const m = findOr404(d.medicines, req.params.id, 'Medicine');
    Object.assign(m, pick(body, ['name', 'form', 'hintIngredients', 'photoIds', 'note']));
    if (body.archived !== undefined) {
      if (body.archived) m.archived = body.archived;
      else delete m.archived;
    }
    if (body.info !== undefined) {
      if (!body.info || typeof body.info !== 'object') throw bad('info must be an object');
      m.info = body.info;
      if (!m.infoSource) m.infoSource = 'manual';
      // Info written by hand replaces a lookup that hasn't started yet: don't spend tokens on it.
      if (m.aiState === 'queued') {
        delete m.aiState;
        delete m.aiQueuedAt;
      }
      if (m.status === 'none' || m.status === 'failed') m.status = 'needs-review';
      delete m.statusReason;
    }
    if (body.status === 'verified') {
      if (!m.info) throw bad('Nothing to confirm — this medicine has no info yet');
      m.status = 'verified';
      m.verifiedAt = nowIso();
    }
    return m;
  });
  res.json(updated);
});

app.delete('/api/medicines/:id', (req, res) => {
  store.update((d) => {
    findOr404(d.medicines, req.params.id, 'Medicine');
    d.medicines = d.medicines.filter((m) => m.id !== req.params.id);
    d.packages = d.packages.filter((p) => p.medicineId !== req.params.id);
  });
  res.status(204).end();
});

// "Get info" / "Retry" / "Refresh info" — the only route that spends Gemini calls
// on an existing medicine. 409 while one is already queued or running.
app.post('/api/medicines/:id/classify', (req, res) => {
  const med = store.update((d) => {
    const m = findOr404(d.medicines, req.params.id, 'Medicine');
    if (m.aiState) throw bad('Already being processed', 409);
    m.aiState = 'queued';
    m.aiQueuedAt = nowIso();
    delete m.aiError;
    if (m.status === 'failed') {
      m.status = 'none';
      delete m.statusReason;
    }
    return m;
  });
  kickWorker();
  res.status(202).json(med);
});

app.post('/api/medicines/:id/proposal/:action', (req, res) => {
  const { action } = req.params;
  if (action !== 'accept' && action !== 'reject') throw bad('Unknown action', 404);
  const med = store.update((d) => {
    const m = findOr404(d.medicines, req.params.id, 'Medicine');
    if (!m.proposal) throw bad('No proposal waiting', 409);
    if (action === 'accept') {
      if (m.info) {
        m.infoHistory = [{ info: m.info, infoSources: m.infoSources, infoBasedOn: m.infoBasedOn, infoModel: m.infoModel, replacedAt: nowIso() }, ...(m.infoHistory || [])].slice(0, 3);
      }
      Object.assign(m, m.proposal, { status: 'verified', verifiedAt: nowIso(), infoSource: 'gemini' });
    }
    delete m.proposal;
    return m;
  });
  res.json(med);
});

// Undo: bring back a previous version (the current one goes into history).
app.post('/api/medicines/:id/history/:index/restore', (req, res) => {
  const med = store.update((d) => {
    const m = findOr404(d.medicines, req.params.id, 'Medicine');
    const i = Number(req.params.index);
    const prev = m.infoHistory?.[i];
    if (!prev) throw bad('No such version', 404);
    const current = { info: m.info, infoSources: m.infoSources, infoBasedOn: m.infoBasedOn, infoModel: m.infoModel, replacedAt: nowIso() };
    m.infoHistory = [current, ...m.infoHistory.filter((_, j) => j !== i)].slice(0, 3);
    Object.assign(m, pick(prev, ['info', 'infoSources', 'infoBasedOn', 'infoModel']));
    return m;
  });
  res.json(med);
});

// ── packages ────────────────────────────────────────────────────────────────

app.post('/api/packages', (req, res) => {
  const body = req.body || {};
  const pkg = validPackage(body);
  const created = store.update((d) => {
    findOr404(d.medicines, body.medicineId, 'Medicine');
    const p = { id: newId(), medicineId: body.medicineId, addedAt: nowIso(), ...pkg };
    d.packages.push(p);
    return p;
  });
  res.status(201).json(created);
});

app.patch('/api/packages/:id', (req, res) => {
  const body = req.body || {};
  const updated = store.update((d) => {
    const p = findOr404(d.packages, req.params.id, 'Package');
    if (body.expiresOn !== undefined || body.openedAt !== undefined || body.quantity !== undefined) validPackage({ ...p, ...body });
    Object.assign(p, pick(body, ['expiresOn', 'openedAt', 'quantity', 'location', 'note']));
    for (const k of ['openedAt', 'quantity']) if (body[k] === null) delete p[k];
    if (body.archived !== undefined) {
      if (body.archived) {
        p.archived = body.archived;
        p.archivedAt = nowIso();
      } else {
        delete p.archived;
        delete p.archivedAt;
      }
    }
    return p;
  });
  res.json(updated);
});

app.delete('/api/packages/:id', (req, res) => {
  store.update((d) => {
    findOr404(d.packages, req.params.id, 'Package');
    d.packages = d.packages.filter((p) => p.id !== req.params.id);
  });
  res.status(204).end();
});

// ── dose log ────────────────────────────────────────────────────────────────

app.post('/api/doses', (req, res) => {
  const body = req.body || {};
  const created = store.update((d) => {
    findOr404(d.people, body.personId, 'Person');
    findOr404(d.medicines, body.medicineId, 'Medicine');
    const units = Number(body.units);
    if (!(units > 0)) throw bad('units must be > 0');
    const takenAt = body.takenAt && !Number.isNaN(Date.parse(body.takenAt)) ? body.takenAt : nowIso();
    const entry = { id: newId(), personId: body.personId, medicineId: body.medicineId, units, takenAt, ...pick(body, ['symptomId', 'note']) };
    d.doseLog.push(entry);
    // Decrement the box being used (the one expiring first), when quantities are tracked.
    if (body.packageId) {
      const p = d.packages.find((x) => x.id === body.packageId);
      if (p && typeof p.quantity === 'number') p.quantity = Math.max(0, p.quantity - units);
    }
    return entry;
  });
  res.status(201).json(created);
});

app.delete('/api/doses/:id', (req, res) => {
  store.update((d) => {
    findOr404(d.doseLog, req.params.id, 'Dose');
    d.doseLog = d.doseLog.filter((x) => x.id !== req.params.id);
  });
  res.status(204).end();
});

// ── people & settings ───────────────────────────────────────────────────────

const BODY_KEYS = ['weightKg', 'weightDate', 'heightCm', 'birthYear', 'gender', 'bodyFatPct'];

// What a person's health profile may hold. It stays on this server: Gemini never sees it.
const CONDITION_IDS = new Set(require('./data/conditions.json').conditions.map((c) => c.id));
const shortText = (v, max = 80) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : undefined);

function cleanHealth(h) {
  if (h === null) return { conditions: [], allergies: [], regular: [] };
  if (typeof h !== 'object' || Array.isArray(h)) throw bad('health must be an object');
  const list = (v, name) => {
    if (v == null) return [];
    if (!Array.isArray(v) || v.length > 30) throw bad(`health.${name} must be a list of at most 30`);
    return v;
  };
  const conditions = [...new Set(list(h.conditions, 'conditions'))];
  for (const c of conditions) if (!CONDITION_IDS.has(c)) throw bad(`unknown condition: ${c}`);
  const allergies = [...new Set(list(h.allergies, 'allergies').map((a) => shortText(a, 60)?.toLowerCase()).filter(Boolean))];
  const regular = list(h.regular, 'regular')
    .map((r) => (r && typeof r === 'object' ? { medicineId: shortText(r.medicineId, 40), name: shortText(r.name), inn: shortText(r.inn, 60)?.toLowerCase() } : null))
    .filter((r) => r && (r.medicineId || r.name))
    .map((r) => Object.fromEntries(Object.entries(r).filter(([, v]) => v !== undefined)));
  return { conditions, allergies, regular };
}

app.patch('/api/people/:id', (req, res) => {
  const body = req.body || {};
  const updated = store.update((d) => {
    const p = findOr404(d.people, req.params.id, 'Person');
    for (const k of ['weightKg', 'heightCm', 'birthYear', 'bodyFatPct']) {
      if (body[k] != null && !(typeof body[k] === 'number' && Number.isFinite(body[k]) && body[k] > 0)) throw bad(`${k} must be a positive number`);
    }
    if (body.gender != null && body.gender !== 'male' && body.gender !== 'female') throw bad('gender must be male or female');
    if (body.health !== undefined) p.health = cleanHealth(body.health);
    Object.assign(p, pick(body, ['name', 'color', 'bodySource', ...BODY_KEYS]));
    for (const k of BODY_KEYS) if (body[k] === null) delete p[k];
    if (body.fromFitness) p.bodySyncedAt = nowIso();
    return p;
  });
  res.json(updated);
});

app.patch('/api/settings', (req, res) => {
  const body = req.body || {};
  const updated = store.update((d) => {
    if (body.lang && !['pt', 'uk', 'en'].includes(body.lang)) throw bad('lang must be pt, uk or en');
    Object.assign(d.settings, pick(body, ['lang', 'activePersonId', 'expiringWithinDays', 'autoClassifyOnAdd', 'aiReadDocuments', 'notifications', 'lastNotifiedOn']));
    return d.settings;
  });
  res.json(updated);
});

// ── photos ──────────────────────────────────────────────────────────────────

const EXT_BY_MIME = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'image/heic': '.heic', 'application/pdf': '.pdf' };

function decodeFile(f) {
  if (!f || typeof f.base64 !== 'string' || !EXT_BY_MIME[f.mime]) throw bad('file must be {mime: image/* or application/pdf, base64}');
  const buf = Buffer.from(f.base64, 'base64');
  if (buf.length === 0) throw bad('empty file');
  if (buf.length > MAX_FILE_BYTES) throw bad('file larger than 25 MB', 413);
  return buf;
}

app.post('/api/photos', (req, res) => {
  const buf = decodeFile(req.body);
  const id = newId();
  fs.writeFileSync(path.join(store.dirs.photos, `${id}${EXT_BY_MIME[req.body.mime]}`), buf);
  res.status(201).json({ id });
});

app.get('/api/photos/:id', (req, res) => {
  if (!/^[a-z0-9]+$/.test(req.params.id)) throw bad('bad id');
  const file = fs.readdirSync(store.dirs.photos).find((f) => f.startsWith(`${req.params.id}.`));
  if (!file) throw bad('Photo not found', 404);
  res.type(mimeOf(file)).sendFile(path.join(store.dirs.photos, file));
});

// ── documents ───────────────────────────────────────────────────────────────

/** path.join that can't leave `base`, whatever the ids and file names in data.json say. */
function inside(base, ...parts) {
  const target = path.resolve(base, ...parts.map(String));
  if (!target.startsWith(path.resolve(base) + path.sep)) throw bad('bad file path');
  return target;
}
const docDir = (doc) => inside(inside(store.dirs.documents, doc.personId), doc.id);
const trashDir = (doc) => inside(path.join(store.dirs.documents, '.trash'), doc.id);
const DOC_META = ['type', 'date', 'title', 'provider', 'doctor', 'tags', 'followUpOn', 'note'];

app.post('/api/documents', wrap(async (req, res) => {
  const body = req.body || {};
  if (!Array.isArray(body.files) || body.files.length === 0) throw bad('at least one file is required');
  const { people, settings } = store.get();
  if (!people.some((p) => p.id === body.personId)) throw bad('Person not found', 404);
  const buffers = body.files.map(decodeFile);
  // Lab PDFs are read by code first: free, instant, and exact. Gemini only for what code can't read.
  const reading = await labs.readLabFiles(body.files.map((f, i) => ({ mime: f.mime, buffer: buffers[i] })));
  // A report names its patient: file it under that person even if another one was selected.
  const owner = (reading && labs.matchPerson(reading.patient?.name, people)) || people.find((p) => p.id === body.personId);
  const id = newId();
  const doc = {
    id,
    personId: owner.id,
    files: body.files.map((f, i) => ({ name: safeName(f.name), mime: f.mime, size: buffers[i].length, storedAs: `${i + 1}-${safeName(f.name)}${path.extname(safeName(f.name)) ? '' : EXT_BY_MIME[f.mime]}` })),
    type: 'other',
    tags: [],
    ...pick(body, DOC_META),
    userEdited: DOC_META.filter((k) => body[k] !== undefined),
    uploadedAt: nowIso(),
  };
  if (reading) labs.applyReading(doc, reading);
  const queue = !reading && (body.read ?? settings.aiReadDocuments);
  if (queue) Object.assign(doc, { aiState: 'queued', aiQueuedAt: nowIso() });
  fs.mkdirSync(docDir(doc), { recursive: true });
  doc.files.forEach((f, i) => fs.writeFileSync(inside(docDir(doc), f.storedAs), buffers[i]));
  store.update((d) => {
    d.documents.push(doc);
    const person = d.people.find((p) => p.id === owner.id);
    if (reading && person) Object.assign(person, labs.profileGaps(person, reading.patient));
  });
  if (queue) kickWorker();
  res.status(201).json(doc);
}));

app.get('/api/documents/export', wrap(async (req, res) => {
  const ids = String(req.query.ids || '').split(',').filter(Boolean);
  const docs = store.get().documents.filter((d) => ids.includes(d.id) && !d.deletedAt);
  if (docs.length === 0) throw bad('No documents selected', 404);
  const zip = new JSZip();
  for (const doc of docs) {
    const folder = zip.folder(safeName(`${doc.date || doc.uploadedAt.slice(0, 10)} ${doc.title || doc.id}`));
    for (const f of doc.files) folder.file(f.storedAs, fs.readFileSync(inside(docDir(doc), f.storedAs)));
  }
  const buf = await zip.generateAsync({ type: 'nodebuffer' });
  res.set('Content-Disposition', 'attachment; filename="documentos.zip"').type('application/zip').send(buf);
}));

app.get('/api/documents/:id/files/:n', (req, res) => {
  const doc = findOr404(store.get().documents, req.params.id, 'Document');
  const f = doc.files[Number(req.params.n)];
  if (!f) throw bad('File not found', 404);
  const dir = doc.deletedAt ? trashDir(doc) : docDir(doc);
  res.type(f.mime);
  if (req.query.download) res.set('Content-Disposition', `attachment; filename="${f.name}"`);
  res.sendFile(inside(dir, f.storedAs));
});

app.patch('/api/documents/:id', (req, res) => {
  const body = req.body || {};
  const updated = store.update((d) => {
    const doc = findOr404(d.documents, req.params.id, 'Document');
    if (body.date != null && !DAY_RE.test(body.date)) throw bad('date must be YYYY-MM-DD');
    if (body.followUpOn != null && !DAY_RE.test(body.followUpOn)) throw bad('followUpOn must be YYYY-MM-DD');
    const changed = DOC_META.filter((k) => body[k] !== undefined);
    Object.assign(doc, pick(body, DOC_META));
    for (const k of changed) if (body[k] === null) delete doc[k];
    doc.userEdited = [...new Set([...(doc.userEdited || []), ...changed])];
    if (body.personId && body.personId !== doc.personId) {
      findOr404(d.people, body.personId, 'Person');
      const from = docDir(doc);
      doc.personId = body.personId;
      fs.mkdirSync(path.dirname(docDir(doc)), { recursive: true });
      fs.renameSync(from, docDir(doc));
    }
    return doc;
  });
  res.json(updated);
});

app.post('/api/documents/:id/read', wrap(async (req, res) => {
  // Re-reading tries code first too; `{ai: true}` forces Gemini.
  const found = findOr404(store.get().documents, req.params.id, 'Document');
  if (!found.deletedAt && !found.aiState && !req.body?.ai) {
    const files = found.files.map((f) => ({ mime: f.mime, buffer: fs.readFileSync(inside(docDir(found), f.storedAs)) }));
    const reading = await labs.readLabFiles(files);
    if (reading) {
      const doc = store.update((d) => {
        const x = findOr404(d.documents, req.params.id, 'Document');
        labs.applyReading(x, reading);
        return x;
      });
      return res.json(doc);
    }
  }
  const doc = store.update((d) => {
    const x = findOr404(d.documents, req.params.id, 'Document');
    if (x.deletedAt) throw bad('Document is in the trash', 409);
    if (x.aiState) throw bad('Already being processed', 409);
    x.aiState = 'queued';
    x.aiQueuedAt = nowIso();
    delete x.aiError;
    return x;
  });
  kickWorker();
  res.status(202).json(doc);
}));

// Soft delete: files move to documents/.trash and are purged after 30 days.
app.delete('/api/documents/:id', (req, res) => {
  const doc = store.get().documents.find((x) => x.id === req.params.id);
  if (!doc) throw bad('Document not found', 404);
  if (!doc.deletedAt) {
    fs.mkdirSync(path.dirname(trashDir(doc)), { recursive: true });
    if (fs.existsSync(docDir(doc))) fs.renameSync(docDir(doc), trashDir(doc));
    store.update((d) => {
      const x = d.documents.find((y) => y.id === doc.id);
      x.deletedAt = nowIso();
      delete x.aiState;
    });
  }
  res.status(204).end();
});

app.post('/api/documents/:id/restore', (req, res) => {
  const doc = store.get().documents.find((x) => x.id === req.params.id);
  if (!doc || !doc.deletedAt) throw bad('Not in the trash', 404);
  fs.mkdirSync(path.dirname(docDir(doc)), { recursive: true });
  if (fs.existsSync(trashDir(doc))) fs.renameSync(trashDir(doc), docDir(doc));
  const restored = store.update((d) => {
    const x = d.documents.find((y) => y.id === doc.id);
    delete x.deletedAt;
    return x;
  });
  res.json(restored);
});

function purgeTrash() {
  const cutoff = Date.now() - TRASH_DAYS * 86400000;
  const old = store.get().documents.filter((d) => {
    if (!d.deletedAt || !(Date.parse(d.deletedAt) < cutoff)) return false;
    try {
      return Boolean(trashDir(d));
    } catch {
      console.error('[saude] not purging a document whose id is not a folder name'); // would delete elsewhere
      return false;
    }
  });
  if (old.length === 0) return;
  for (const doc of old) fs.rmSync(trashDir(doc), { recursive: true, force: true });
  const ids = new Set(old.map((d) => d.id));
  store.update(
    (d) => {
      d.documents = d.documents.filter((x) => !ids.has(x.id));
    },
    { force: true }
  );
}

// ── backup ──────────────────────────────────────────────────────────────────

const BACKUP_FORMAT = 'saude-backup';
const isSafeId = (id) => typeof id === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(id);

/**
 * A backup is a file somebody handed over. Its ids and file names become paths on this server
 * (which file to serve, which folder the trash purge deletes) and its types become response
 * types, so an edited one could read or delete anything the server can reach.
 */
function checkImported(data) {
  const refuse = (what) => {
    throw bad(`Backup refused: ${what}`);
  };
  const list = (v, name) => (v === undefined ? [] : Array.isArray(v) ? v : refuse(`${name} is not a list`));
  for (const name of ['medicines', 'packages', 'doseLog', 'documents', 'people']) {
    for (const item of list(data[name], name)) if (!item || typeof item !== 'object' || !isSafeId(item.id)) refuse(`bad id in ${name}`);
  }
  for (const doc of list(data.documents, 'documents')) {
    if (!isSafeId(doc.personId)) refuse('bad person in a document');
    if (!Array.isArray(doc.files)) refuse('a document has no files');
    for (const f of doc.files) {
      if (typeof f?.storedAs !== 'string' || /[/\\\0]/.test(f.storedAs) || /^\.*$/.test(f.storedAs)) refuse('bad file name');
      if (!Object.hasOwn(EXT_BY_MIME, f.mime)) refuse('unknown file type');
    }
  }
}

app.get('/api/export', wrap(async (req, res) => {
  const zip = new JSZip();
  zip.file('data.json', JSON.stringify({ format: BACKUP_FORMAT, exportedAt: nowIso(), data: store.get() }, null, 2));
  for (const f of fs.readdirSync(store.dirs.photos)) zip.file(`photos/${f}`, fs.readFileSync(path.join(store.dirs.photos, f)));
  for (const doc of store.get().documents.filter((d) => !d.deletedAt)) {
    for (const f of doc.files) {
      const p = inside(docDir(doc), f.storedAs);
      if (fs.existsSync(p)) zip.file(`documents/${doc.personId}/${doc.id}/${f.storedAs}`, fs.readFileSync(p));
    }
  }
  const buf = await zip.generateAsync({ type: 'nodebuffer' });
  res.set('Content-Disposition', `attachment; filename="saude-backup-${nowIso().slice(0, 10)}.zip"`).type('application/zip').send(buf);
}));

app.post('/api/import', wrap(async (req, res) => {
  if (typeof req.body?.base64 !== 'string') throw bad('base64 zip required');
  let zip;
  try {
    zip = await JSZip.loadAsync(Buffer.from(req.body.base64, 'base64'));
  } catch {
    throw bad('Not a valid backup file (zip)');
  }
  const entry = zip.file('data.json');
  if (!entry) throw bad('Backup has no data.json');
  let parsed;
  try {
    parsed = JSON.parse(await entry.async('string'));
  } catch {
    throw bad('Backup data.json is not valid JSON');
  }
  if (parsed?.format !== BACKUP_FORMAT || !parsed.data || !Array.isArray(parsed.data.medicines)) throw bad('Not a Saúde backup');
  checkImported(parsed.data);
  // Files first, data last: a failed import never leaves data pointing at missing files.
  const writes = [];
  zip.forEach((rel, file) => {
    if (file.dir || (!rel.startsWith('photos/') && !rel.startsWith('documents/'))) return;
    if (rel.includes('..')) return;
    writes.push(file.async('nodebuffer').then((buf) => {
      const target = inside(path.dirname(DATA_FILE), rel);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, buf);
    }));
  });
  await Promise.all(writes);
  store.replace(parsed.data, { force: true });
  res.json({ ok: true, medicines: store.get().medicines.length, documents: store.get().documents.length });
}));

// ── errors ──────────────────────────────────────────────────────────────────

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  const status = err.status || (err.type === 'entity.too.large' ? 413 : 500);
  if (status >= 500) console.error('[saude]', err);
  res.status(status).json({ error: err.message, code: err.code });
});

if (require.main === module) {
  purgeTrash();
  app.listen(PORT, HOST, () => {
    console.log(`Saúde API on http://${HOST}:${PORT}`);
    kickWorker(); // anything left queued from before a restart
  });
}

module.exports = app;
module.exports.store = store;
module.exports.worker = worker;
module.exports.purgeTrash = purgeTrash;
