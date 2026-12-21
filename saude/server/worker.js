// The AI queue. Gemini costs money, so the rules are strict (see PLAN.md §3
// "Token budget"):
//   - only items the user (or an add with auto-classify on) explicitly queued
//     ever run: `aiState: 'queued'` is the only way in;
//   - one item at a time, with a gap between items;
//   - a failure is final for that request — nothing re-queues itself;
//   - no key → items simply stay queued, nothing is spent.
const fs = require('fs');
const path = require('path');
const classify = require('./ai/classify');
const gemini = require('./ai/gemini');

const GAP_MS = 3000;
const MAX_INLINE_BYTES = 19 * 1024 * 1024;

const MIME_BY_EXT = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.heic': 'image/heic', '.pdf': 'application/pdf' };
const mimeOf = (file) => MIME_BY_EXT[path.extname(file).toLowerCase()] || 'application/octet-stream';

function createWorker({ store, getKey = () => gemini.resolveKey().key, gapMs = GAP_MS, now = () => new Date() }) {
  let running = false;
  let current = null;
  let lastError = null;

  function nextJob() {
    const d = store.get();
    const items = [
      ...d.medicines.filter((m) => m.aiState === 'queued').map((m) => ({ kind: 'medicine', id: m.id, at: m.aiQueuedAt || '' })),
      ...d.documents.filter((x) => x.aiState === 'queued' && !x.deletedAt).map((x) => ({ kind: 'document', id: x.id, at: x.aiQueuedAt || '' })),
    ];
    items.sort((a, b) => a.at.localeCompare(b.at));
    return items[0] || null;
  }

  function recordUsage(job) {
    return (step, usage, ok) =>
      store.update((d) => {
        d.aiUsage.push({ at: now().toISOString(), [job.kind === 'medicine' ? 'medicineId' : 'documentId']: job.id, step, inputTokens: usage.inputTokens, outputTokens: usage.outputTokens, ok });
        if (d.aiUsage.length > 2000) d.aiUsage = d.aiUsage.slice(-2000);
      });
  }

  function setState(kind, id, patch) {
    store.update((d) => {
      const list = kind === 'medicine' ? d.medicines : d.documents;
      const item = list.find((x) => x.id === id);
      if (item) Object.assign(item, patch);
    });
  }

  async function runMedicine(job, apiKey) {
    const d = store.get();
    const med = d.medicines.find((m) => m.id === job.id);
    if (!med) return;
    const photos = (med.photoIds || [])
      .map((pid) => {
        const file = fs.readdirSync(store.dirs.photos).find((f) => f.startsWith(`${pid}.`));
        return file ? { mime: mimeOf(file), base64: fs.readFileSync(path.join(store.dirs.photos, file)).toString('base64') } : null;
      })
      .filter(Boolean);
    const isRefresh = Boolean(med.info);
    try {
      const result = await classify.classifyMedicine({
        apiKey,
        med: { name: med.name, hintIngredients: med.hintIngredients },
        photos,
        people: d.people,
        now: now(),
        onUsage: recordUsage(job),
      });
      const stamp = now().toISOString();
      store.update((dd) => {
        const m = dd.medicines.find((x) => x.id === job.id);
        if (!m) return;
        delete m.aiState;
        delete m.aiQueuedAt;
        delete m.aiError;
        const payload = { info: result.info, infoSources: result.sources, infoModel: result.model, infoBasedOn: result.infoBasedOn, classifiedAt: stamp };
        if (isRefresh && m.info) {
          // A refresh never overwrites — it becomes a proposal the user accepts or drops.
          m.proposal = payload;
        } else {
          Object.assign(m, payload, { status: 'needs-review', infoSource: 'gemini' });
          delete m.statusReason;
          if (!m.form) m.form = result.info.form;
        }
      });
    } catch (err) {
      lastError = err.message;
      store.update((dd) => {
        const m = dd.medicines.find((x) => x.id === job.id);
        if (!m) return;
        delete m.aiState;
        delete m.aiQueuedAt;
        if (m.info) {
          m.aiError = { message: err.message, at: now().toISOString() };
        } else {
          m.status = 'failed';
          m.statusReason = err.notIdentified ? err.message : `AI error: ${err.message}`;
        }
      });
    }
  }

  async function runDocument(job, apiKey) {
    const doc = store.get().documents.find((x) => x.id === job.id);
    if (!doc) return;
    try {
      const dir = path.join(store.dirs.documents, doc.personId, doc.id);
      const total = doc.files.reduce((s, f) => s + (f.size || 0), 0);
      if (total > MAX_INLINE_BYTES) throw new Error('Files too large for AI reading (over 19 MB) — fill the details by hand.');
      const files = doc.files.map((f) => ({ mime: f.mime, base64: fs.readFileSync(path.join(dir, f.storedAs)).toString('base64') }));
      const result = await classify.readDocument({ apiKey, files, onUsage: recordUsage(job) });
      store.update((d) => {
        const x = d.documents.find((y) => y.id === job.id);
        if (!x) return;
        delete x.aiState;
        delete x.aiQueuedAt;
        delete x.aiError;
        const { summary, labResults, prescribed, ...meta } = result.info;
        x.ai = { summary, labResults, prescribed, model: result.model, readAt: now().toISOString() };
        const edited = new Set(x.userEdited || []);
        for (const [k, v] of Object.entries(meta)) if (!edited.has(k) && v != null) x[k] = v;
      });
    } catch (err) {
      lastError = err.message;
      setState('document', job.id, { aiState: undefined, aiQueuedAt: undefined, aiError: { message: err.message, at: now().toISOString() } });
    }
  }

  async function loop() {
    if (running) return;
    running = true;
    try {
      for (;;) {
        const job = nextJob();
        if (!job) break;
        const apiKey = getKey();
        if (!apiKey) {
          lastError = 'Gemini key not found';
          break; // items stay queued until a key exists
        }
        current = job;
        setState(job.kind, job.id, { aiState: 'running' });
        if (job.kind === 'medicine') await runMedicine(job, apiKey);
        else await runDocument(job, apiKey);
        current = null;
        if (nextJob() && gapMs > 0) await classify.sleep(gapMs);
      }
    } finally {
      running = false;
      current = null;
    }
  }

  return {
    /** Start processing if idle. Returns the loop promise (tests await it). */
    kick: () => loop(),
    status: () => ({ running, current, lastError, hasKey: Boolean(getKey()) }),
  };
}

module.exports = { createWorker, mimeOf };
