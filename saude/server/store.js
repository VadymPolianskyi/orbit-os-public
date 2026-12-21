// Disk persistence for Saúde: one JSON file (DATA_FILE, default server/data.json)
// plus binary files (photos, documents) in sibling directories.
//
// Health data deserves more protection than localStorage gave finance-tracker on
// 2026-10-13, so:
//   - every write goes to a temp file first and is renamed over the real one
//     (a crash mid-write can never leave half a JSON file);
//   - the first write of each day copies the previous file to backups/ and
//     keeps the newest BACKUP_KEEP copies;
//   - a write that would drop more than half of the medicines or documents at
//     once is refused (the shrink guard) — import/restore bypass it explicitly.
const fs = require('fs');
const path = require('path');

const DATA_VERSION = 1;
const BACKUP_KEEP = 30;

function defaultData() {
  return {
    version: DATA_VERSION,
    medicines: [],
    packages: [],
    doseLog: [],
    documents: [],
    people: [
      { id: 'p1', name: 'Vadym', color: 'teal', bodySource: 'fitness' },
      { id: 'p2', name: 'Esposa', color: 'rose', bodySource: 'manual', gender: 'female' },
    ],
    settings: {
      lang: 'pt',
      activePersonId: 'p1',
      expiringWithinDays: 60,
      autoClassifyOnAdd: true,
      aiReadDocuments: true,
      notifications: true,
      lastNotifiedOn: null,
    },
    customSymptoms: [],
    aiUsage: [],
  };
}

/** Fill in anything a older/partial file is missing, without dropping unknown fields. */
function migrate(raw) {
  const base = defaultData();
  if (!raw || typeof raw !== 'object') return base;
  const out = { ...base, ...raw, version: DATA_VERSION };
  for (const key of ['medicines', 'packages', 'doseLog', 'documents', 'customSymptoms', 'aiUsage']) {
    if (!Array.isArray(out[key])) out[key] = [];
  }
  if (!Array.isArray(out.people) || out.people.length === 0) out.people = base.people;
  out.settings = { ...base.settings, ...(raw.settings || {}) };
  // A crash or restart mid-call leaves 'running' behind; it goes back to the queue
  // (the user asked for that call) rather than silently disappearing.
  for (const m of out.medicines) if (m.aiState === 'running') m.aiState = 'queued';
  for (const d of out.documents) if (d.aiState === 'running') d.aiState = 'queued';
  return out;
}

function createStore(dataFile) {
  const dir = path.dirname(dataFile);
  const dirs = {
    backups: path.join(dir, 'backups'),
    photos: path.join(dir, 'photos'),
    documents: path.join(dir, 'documents'),
  };
  for (const d of Object.values(dirs)) fs.mkdirSync(d, { recursive: true });

  let data;
  try {
    data = migrate(JSON.parse(fs.readFileSync(dataFile, 'utf8')));
  } catch (err) {
    if (err.code !== 'ENOENT') {
      // Unreadable file: keep it aside instead of overwriting it with defaults.
      const aside = `${dataFile}.corrupt-${Date.now()}`;
      fs.copyFileSync(dataFile, aside);
      console.error(`[saude] data file unreadable, copied to ${aside}: ${err.message}`);
    }
    data = defaultData();
  }

  let rev = 0;
  const listeners = new Set();

  function backupOncePerDay() {
    if (!fs.existsSync(dataFile)) return;
    const day = new Date().toISOString().slice(0, 10);
    const target = path.join(dirs.backups, `data-${day}.json`);
    if (fs.existsSync(target)) return;
    fs.copyFileSync(dataFile, target);
    const all = fs.readdirSync(dirs.backups).filter((f) => /^data-\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort();
    for (const old of all.slice(0, Math.max(0, all.length - BACKUP_KEEP))) fs.unlinkSync(path.join(dirs.backups, old));
  }

  function shrinks(next) {
    const big = (before, after) => before >= 4 && after < before / 2;
    return big(data.medicines.length, next.medicines.length) || big(data.documents.length, next.documents.length);
  }

  function write(next, { force = false } = {}) {
    if (!force && shrinks(next)) {
      throw Object.assign(new Error('Refused: this change would delete more than half of your records at once.'), { status: 409, code: 'SHRINK_GUARD' });
    }
    backupOncePerDay();
    const tmp = `${dataFile}.tmp-${process.pid}`;
    fs.writeFileSync(tmp, JSON.stringify(next, null, 2));
    fs.renameSync(tmp, dataFile);
    data = next;
    rev += 1;
    for (const l of listeners) l(rev);
  }

  return {
    dirs,
    get: () => data,
    rev: () => rev,
    /** Apply a mutation to a deep copy and persist it. Returns the mutator's result. */
    update(mutator, opts) {
      const next = structuredClone(data);
      const result = mutator(next);
      write(next, opts);
      return result;
    },
    replace(next, opts) {
      write(migrate(next), opts);
    },
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
}

module.exports = { createStore, defaultData, migrate, DATA_VERSION };
