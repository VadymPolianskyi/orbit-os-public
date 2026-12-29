require('dotenv').config();
const express = require('express');
const { refuseRebinding } = require('./localRequest');
const cors = require('cors');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 8747;
const WEBHOOK_SECRET = process.env.WEBHOOK_SECRET || null;
// Overridable so tests can point at a throwaway temp file.
const DATA_FILE = process.env.DATA_FILE || path.join(__dirname, 'data.json');
// The frontend that polls /pending and /ack. The webhook itself is called by
// the phone (no Origin header), so it stays reachable on the LAN.
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || 'http://localhost:5178,http://127.0.0.1:5178')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);
// Delivered workouts are only kept this long (for webhook dedupe), then pruned.
const DELIVERED_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;

const DEFAULT_DATA = { workouts: [] };

function loadData() {
  if (!fs.existsSync(DATA_FILE)) return { ...DEFAULT_DATA, workouts: [] };
  try {
    const parsed = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
    // A hand-edited or truncated file may parse fine but not have the expected
    // shape — every route assumes `workouts` is an array.
    const workouts = parsed && Array.isArray(parsed.workouts) ? parsed.workouts : [];
    return { ...DEFAULT_DATA, ...(parsed && typeof parsed === 'object' ? parsed : {}), workouts };
  } catch (e) {
    const backup = `${DATA_FILE}.corrupt-${Date.now()}`;
    try {
      fs.copyFileSync(DATA_FILE, backup);
    } catch {
      // best effort
    }
    console.error(`Failed to read data.json (${e.message}), backed up to ${backup}, starting fresh`);
    return { ...DEFAULT_DATA, workouts: [] };
  }
}

function saveData(data) {
  const tmp = DATA_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
  fs.renameSync(tmp, DATA_FILE);
}

let data = loadData();

app.use(refuseRebinding);
app.use(
  cors({
    origin(origin, cb) {
      cb(null, !origin || ALLOWED_ORIGINS.includes(origin));
    },
  })
);
app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (origin && !ALLOWED_ORIGINS.includes(origin)) {
    return res.status(403).json({ error: 'origin not allowed' });
  }
  next();
});

// /pending and /ack are only for the frontend running on this same machine —
// other devices on the LAN may only push to the webhook. Deployed behind the
// reverse proxy (deploy/), every request arrives from the proxy, and the proxy's
// login gate is what protects these two, so LOOPBACK_ONLY=false turns this off.
const LOOPBACK_ONLY = process.env.LOOPBACK_ONLY !== 'false';
function isLoopback(req) {
  const addr = req.socket.remoteAddress || '';
  return addr === '127.0.0.1' || addr === '::1' || addr === '::ffff:127.0.0.1';
}
function requireLoopback(req, res, next) {
  if (!LOOPBACK_ONLY || isLoopback(req)) return next();
  res.status(403).json({ error: 'only available from this machine' });
}
// The queue holds ONE person's Apple Health workouts (one iPhone Shortcut feeds it), so in
// production only that person may read or ack it: WORKOUT_SYNC_USERS lists their logins
// (tinyauth username and/or Google email). Caddy passes the signed-in user as
// Remote-User / Remote-Email and strips any copy a client sent, so the headers can be
// trusted here. Unset (local dev) = no check: the frontend's own person check applies.
const WORKOUT_SYNC_USERS = (process.env.WORKOUT_SYNC_USERS || '')
  .split(',')
  .map((s) => s.trim().toLowerCase())
  .filter(Boolean);
function requireWorkoutOwner(req, res, next) {
  if (WORKOUT_SYNC_USERS.length === 0) return next();
  const who = [req.get('Remote-User'), req.get('Remote-Email')].filter(Boolean).map((s) => s.toLowerCase());
  if (who.some((w) => WORKOUT_SYNC_USERS.includes(w))) return next();
  res.status(403).json({ error: 'these workouts belong to someone else' });
}
app.use(express.json({ limit: '1mb' }));

// Apple Health's HKWorkoutActivityType display names (as surfaced by the
// Shortcuts app's "Get Details of Health Sample" action) → this app's
// ActivityType (src/types/index.ts). Best-effort substring match, case
// insensitive; anything unrecognized lands on 'other' rather than guessing
// wrong. 'muaythai' and 'surfing' have no Apple Health equivalent, so those
// stay manually logged — not included here on purpose.
const TYPE_MAP = [
  [/running/i, 'running'],
  [/walking/i, 'walking'],
  [/hiking/i, 'hiking'],
  [/cycling/i, 'cycling'],
  [/swimming/i, 'swimming'],
  [/yoga/i, 'yoga'],
  [/high intensity interval|hiit/i, 'hiit'],
  [/strength training|functional strength|traditional strength|core training|weight ?lifting/i, 'gym'],
];

function mapActivityType(raw) {
  if (!raw) return 'other';
  for (const [re, type] of TYPE_MAP) {
    if (re.test(raw)) return type;
  }
  return 'other';
}

// Accepts a bare YYYY-MM-DD, a full ISO datetime, or anything else Date can
// parse (e.g. Shortcuts' "Aug 12, 2026 at 7:30 PM"). WorkoutSession.date is
// date-only (src/types/index.ts), so datetimes are converted to the *local*
// calendar day of this machine — slicing "…T23:30:00Z" would give the UTC day.
function toDateOnly(value) {
  if (!value) return null;
  const str = String(value).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;
  const parsed = new Date(str.replace(/\s+at\s+/i, ' '));
  if (Number.isNaN(parsed.getTime())) return null;
  const pad = (n) => String(n).padStart(2, '0');
  return `${parsed.getFullYear()}-${pad(parsed.getMonth() + 1)}-${pad(parsed.getDate())}`;
}

const MAX_TEXT_LENGTH = 200;

class ValidationError extends Error {}

// Number or numeric string ("1800" — Shortcuts sometimes sends text) → finite,
// non-negative number. Absent (undefined/null/'') → undefined. Anything else
// (NaN, Infinity, negatives, objects, "abc") is rejected rather than stored.
function parseAmount(value, field) {
  if (value === undefined || value === null || value === '') return undefined;
  const n = typeof value === 'number' ? value : typeof value === 'string' ? Number(value.trim()) : NaN;
  if (!Number.isFinite(n) || n < 0) throw new ValidationError(`${field} must be a non-negative number`);
  return n;
}

// Optional short string (name, type, externalId) — type-checked and capped.
function parseText(value, field) {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'string') throw new ValidationError(`${field} must be a string`);
  const trimmed = value.trim();
  if (trimmed.length > MAX_TEXT_LENGTH) throw new ValidationError(`${field} must be at most ${MAX_TEXT_LENGTH} characters`);
  return trimmed || undefined;
}

function parseWorkoutBody(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new ValidationError('request body must be a JSON object');
  }
  const date = toDateOnly(parseText(body.date, 'date') ?? parseText(body.startDate, 'startDate'));

  const minutes = parseAmount(body.durationMin, 'durationMin');
  const seconds = parseAmount(body.durationSec, 'durationSec');
  const rawSeconds = parseAmount(body.duration, 'duration'); // Shortcuts' raw workout duration is in seconds
  const durationMin = minutes ?? (seconds != null ? seconds / 60 : rawSeconds != null ? rawSeconds / 60 : undefined);

  if (!date || !durationMin || durationMin <= 0) {
    throw new ValidationError('date and a positive duration (durationMin or durationSec) are required');
  }

  return {
    date,
    durationMin,
    caloriesBurned: parseAmount(body.caloriesBurned, 'caloriesBurned') ?? parseAmount(body.calories, 'calories'),
    rawType: parseText(body.type, 'type') ?? parseText(body.activityType, 'activityType'),
    name: parseText(body.name, 'name'),
    externalId: parseText(body.externalId, 'externalId') ?? null,
  };
}

function checkSecret(req, res) {
  if (!WEBHOOK_SECRET) return true; // no secret configured — open on the LAN, warned about once at boot
  const given = Buffer.from(req.get('x-webhook-secret') || '');
  const expected = Buffer.from(WEBHOOK_SECRET);
  if (given.length === expected.length && crypto.timingSafeEqual(given, expected)) return true;
  res.status(401).json({ error: 'invalid or missing X-Webhook-Secret header' });
  return false;
}

// ---- Workouts (fed by an iOS Shortcuts automation — see fitness-tracker/CLAUDE.md § Apple Health sync) ----

app.post('/api/workouts/webhook', (req, res) => {
  if (!checkSecret(req, res)) return;

  let parsed;
  try {
    parsed = parseWorkoutBody(req.body);
  } catch (e) {
    if (e instanceof ValidationError) return res.status(400).json({ error: e.message });
    throw e;
  }
  const { date, durationMin, caloriesBurned, rawType, name, externalId } = parsed;

  // Dedupe on externalId when the Shortcut supplies one (Apple Health's workout
  // UUID) — a retried/re-fired automation run must not create a second session.
  if (externalId) {
    const existing = data.workouts.find((w) => w.externalId === externalId);
    if (existing) return res.status(200).json(existing);
  }

  const workout = {
    id: crypto.randomUUID(),
    externalId,
    type: mapActivityType(rawType),
    name: name || rawType || 'Apple Health workout',
    date,
    durationMin: Math.max(1, Math.round(durationMin)),
    caloriesBurned,
    receivedAt: new Date().toISOString(),
    delivered: false,
  };

  data.workouts.push(workout);
  saveData(data);
  res.status(201).json(workout);
});

// Polled by the fitness-tracker frontend (src/hooks/useWorkoutSync.ts).
app.get('/api/workouts/pending', requireLoopback, requireWorkoutOwner, (req, res) => {
  res.json(data.workouts.filter((w) => !w.delivered));
});

// Called by the frontend right after it imports a pending workout into its own
// store — marks it delivered so the next poll doesn't import it a second time.
app.post('/api/workouts/:id/ack', requireLoopback, requireWorkoutOwner, (req, res) => {
  const workout = data.workouts.find((w) => w.id === req.params.id);
  if (!workout) return res.status(404).json({ error: 'workout not found' });
  workout.delivered = true;
  workout.deliveredAt = new Date().toISOString();
  const cutoff = Date.now() - DELIVERED_RETENTION_MS;
  data.workouts = data.workouts.filter(
    (w) => !w.delivered || new Date(w.deliveredAt || w.receivedAt).getTime() >= cutoff
  );
  saveData(data);
  res.json(workout);
});

app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    workoutCount: data.workouts.length,
    pendingCount: data.workouts.filter((w) => !w.delivered).length,
  });
});

// Malformed/oversized JSON bodies from express.json() — answer with a JSON 400
// (413 for too large) instead of Express's default HTML error page.
app.use((err, req, res, next) => {
  if (err && err.type === 'entity.parse.failed') return res.status(400).json({ error: 'invalid JSON body' });
  if (err && err.type === 'entity.too.large') return res.status(413).json({ error: 'request body too large' });
  console.error(err);
  res.status(500).json({ error: 'internal error' });
});

module.exports = app;

if (require.main === module) {
  if (!WEBHOOK_SECRET) {
    console.warn('WEBHOOK_SECRET not set — /api/workouts/webhook accepts requests from anyone on the LAN. Set it in server/.env.');
  }

  app.listen(PORT, () => {
    console.log(`Fitness sync API → http://localhost:${PORT}`);
    console.log(`Data file        → ${DATA_FILE}`);
  });
}
