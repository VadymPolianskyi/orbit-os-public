// Two small JSON files in DATA_DIR: usage.json (money spent per month) and answers.json
// (the last review of each kind, plus recent ones by content so asking twice is free).
const fs = require('fs');
const path = require('path');

const KEEP_ANSWERS = 60;
const KEEP_MONTHS = 13;

function readJson(file, fallback) {
  let raw;
  try {
    raw = fs.readFileSync(file, 'utf8');
  } catch (err) {
    if (err.code === 'ENOENT') return fallback;
    throw err;
  }
  try {
    return JSON.parse(raw);
  } catch {
    // Keep the unreadable file for a look; the caller starts fresh.
    fs.renameSync(file, `${file}.corrupt-${Date.now()}`);
    return fallback;
  }
}

function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(value));
  fs.renameSync(tmp, file);
}

/** "2026-12-22" in Brazil: the day and month limits follow the household's clock. */
const localDay = (now) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(now);

function createStore(dataDir, { now = () => new Date() } = {}) {
  const usageFile = path.join(dataDir, 'usage.json');
  const answersFile = path.join(dataDir, 'answers.json');
  const usage = readJson(usageFile, { months: {}, day: {} });
  const answers = readJson(answersFile, { byKey: {}, latest: {} });
  let reserved = 0; // US$ held for calls still running

  function month() {
    const key = localDay(now()).slice(0, 7);
    if (!usage.months[key]) {
      usage.months[key] = { usd: 0, calls: 0, byTask: {} };
      for (const old of Object.keys(usage.months).sort().slice(0, -KEEP_MONTHS)) delete usage.months[old];
    }
    return usage.months[key];
  }
  function today() {
    const key = localDay(now());
    if (usage.day.date !== key) usage.day = { date: key, calls: {} };
    return usage.day.calls;
  }

  return {
    spent: () => month().usd,
    monthSummary: () => structuredClone(month()),
    callsToday: (person) => today()[person] || 0,

    /** Hold a call's worst case. Returns null when it would go past the budget. */
    reserve(worst, budget) {
      if (month().usd + reserved + worst > budget) return null;
      reserved += worst;
      let open = true;
      return (cost, task, person) => {
        if (!open) return;
        open = false;
        reserved = Math.max(0, reserved - worst);
        const m = month();
        m.usd += cost;
        m.calls += 1;
        const byTask = (m.byTask[task] ||= { usd: 0, calls: 0 });
        byTask.usd += cost;
        byTask.calls += 1;
        if (person) today()[person] = (today()[person] || 0) + 1;
        writeJson(usageFile, usage);
      };
    },

    cached: (key) => answers.byKey[key] || null,
    latest: (slot) => answers.byKey[answers.latest[slot]] || null,
    remember(key, slot, answer) {
      delete answers.byKey[key]; // re-insert last, so the oldest are dropped first
      answers.byKey[key] = answer;
      answers.latest[slot] = key;
      const pinned = new Set(Object.values(answers.latest));
      const keys = Object.keys(answers.byKey);
      let extra = keys.length - KEEP_ANSWERS;
      for (const k of keys) {
        if (extra <= 0) break;
        if (pinned.has(k)) continue;
        delete answers.byKey[k];
        extra -= 1;
      }
      writeJson(answersFile, answers);
    },
  };
}

module.exports = { createStore, localDay };
