// STATE_DIR/state.json (0600): the Google connection, the encryption key, settings, history.
// It never goes into a backup: it holds the key those backups are locked with.
const fs = require('fs');
const path = require('path');
const { validTimeZone, MODES, HOURS } = require('./schedule');

const DEFAULT_SETTINGS = {
  mode: 'daily',
  everyHours: 12,
  at: '04:15',
  weekday: 0,
  timeZone: 'America/Sao_Paulo',
  keepDays: 30,
  keepAtLeast: 5,
  keepMonthly: 12,
  exclude: [],
};
const HISTORY = 50;

const whole = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;
const CHECKS = {
  mode: (v) => MODES.includes(v),
  everyHours: (v) => HOURS.includes(v),
  at: (v) => typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v),
  weekday: (v) => whole(v, 0, 6),
  timeZone: validTimeZone,
  keepDays: (v) => whole(v, 0, 3650),
  keepAtLeast: (v) => whole(v, 1, 100),
  keepMonthly: (v) => whole(v, 0, 60),
  exclude: (v) => Array.isArray(v) && v.length <= 20 && v.every((x) => typeof x === 'string' && /^[a-z0-9][a-z0-9-]{0,40}$/.test(x)),
};

/** The first bad field's name, or null. Unknown fields are bad too. */
function badSetting(patch) {
  if (patch === null || typeof patch !== 'object' || Array.isArray(patch)) return 'settings';
  return Object.keys(patch).find((k) => !Object.hasOwn(CHECKS, k) || !CHECKS[k](patch[k])) ?? null;
}

function createStore(stateDir) {
  const file = path.join(stateDir, 'state.json');
  fs.mkdirSync(stateDir, { recursive: true });
  let state = {};
  if (fs.existsSync(file)) {
    // Unreadable = stop, loudly. Starting over would make a new key and orphan every old backup.
    state = JSON.parse(fs.readFileSync(file, 'utf8'));
  }
  state = { tokens: null, account: null, folder: null, key: null, keySaved: false, scheduleFrom: null, retry: null, history: [], verified: {}, ...state };
  state.settings = { ...DEFAULT_SETTINGS, ...state.settings };

  function save(patch) {
    state = { ...state, ...patch };
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(state, null, 1), { mode: 0o600 });
    fs.renameSync(tmp, file);
    return state;
  }
  return {
    get: () => state,
    save,
    addHistory: (entry, patch = {}) => save({ ...patch, history: [entry, ...state.history].slice(0, HISTORY) }),
  };
}

module.exports = { createStore, badSetting, DEFAULT_SETTINGS };
