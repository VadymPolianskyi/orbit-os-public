// The self-improving part of Event Scout. Every save / "vou" / "fui" / rating /
// dismiss is logged as a feedback entry (a snapshot of the event's tags, facet,
// venue, distance at that moment — the event itself may be gone after the next
// research run). Everything the app "knows" about the user's taste is derived
// from that log on demand by computeLearning(): nothing is stored pre-computed,
// so it can never drift out of sync, and "reset" is just clearing the log.
//
// What the derived model drives:
// - ranking (ranking/score.js): tag weights, facet utility, distance tolerance
// - search (planFacets + promptMemory): which search facets get the call budget,
//   which venues/sources the prompts point at, which kinds of titles to avoid
// - reflection (ai/reflect.js): an LLM-written PT summary of likes/dislikes
const { TAGS, SEED_TAG_WEIGHTS, normalizeTags } = require('./tags');

const DISMISS_REASONS = ['not_my_type', 'too_far', 'bad_date', 'already_know', 'bad_info'];
const ACTIONS = ['save', 'unsave', 'going', 'visited', 'liked', 'disliked', 'dismissed'];
const HALF_LIFE_DAYS = 90;
const MAX_TAG_WEIGHT = 3;
const BASE_DISTANCE_KM = 30;
const MAX_DISTANCE_KM = 150;
const MAX_FEEDBACK = 2000;
const FACET_PRIOR_STRENGTH = 4;
const DAY_MS = 24 * 60 * 60 * 1000;

function hostOf(url) {
  try {
    const host = new URL(url).hostname.replace(/^www\./, '');
    return host === 'google.com' ? null : host;
  } catch {
    return null;
  }
}

// A snapshot of what matters for learning — not the whole event.
function feedbackEntry(event, action, { reason, now = new Date() } = {}) {
  return {
    eventId: event.id,
    action,
    reason: action === 'dismissed' && DISMISS_REASONS.includes(reason) ? reason : undefined,
    title: event.title,
    category: event.category,
    tags: normalizeTags(event.tags),
    facet: event.facet || undefined,
    venue: event.venue || undefined,
    source: hostOf(event.url) || undefined,
    distanceKm: typeof event.distanceKm === 'number' ? event.distanceKm : undefined,
    at: now.toISOString(),
  };
}

// How much one entry says about the user's *taste* (positive = likes it).
// Dismissing because of the date, or because they already know the event,
// says nothing about taste; "too far" is about distance, not the event itself.
function tasteValue(entry) {
  switch (entry.action) {
    case 'save': return 1;
    case 'unsave': return -1;
    case 'going': return 2;
    case 'visited': return 3;
    case 'liked': return 2;
    case 'disliked': return -2;
    case 'dismissed':
      if (entry.reason === 'not_my_type') return -1.5;
      if (entry.reason === undefined) return -0.75;
      return 0;
    default: return 0;
  }
}

// Search quality, per facet: a bad-info dismissal is the facet's fault even
// though it says nothing about taste.
function facetValue(entry) {
  if (entry.action === 'dismissed' && entry.reason === 'bad_info') return -0.5;
  return tasteValue(entry);
}

function decay(at, now) {
  const age = (now.getTime() - new Date(at).getTime()) / DAY_MS;
  if (!Number.isFinite(age) || age <= 0) return 1;
  return Math.pow(0.5, age / HALF_LIFE_DAYS);
}

const clip = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const isPositive = (e) => ['save', 'going', 'visited', 'liked'].includes(e.action);

function computeLearning(feedback = [], { manualTagBias = {} } = {}, now = new Date()) {
  const entries = [...feedback].filter((e) => e && ACTIONS.includes(e.action)).sort((a, b) => (a.at < b.at ? -1 : 1));

  const tagWeights = {};
  for (const t of TAGS) tagWeights[t] = (SEED_TAG_WEIGHTS[t] ?? 0) + (Number(manualTagBias[t]) || 0);

  const facetStats = {};
  const venueScore = new Map();
  const sourceScore = new Map();
  const avoidTitles = [];
  let distanceToleranceKm = BASE_DISTANCE_KM;

  for (const e of entries) {
    const d = decay(e.at, now);
    const taste = tasteValue(e) * d;
    const tags = normalizeTags(e.tags);
    if (taste !== 0 && tags.length > 0) {
      // Spread over the tags so a 6-tag event doesn't move 6 weights fully.
      const per = (taste * 0.6) / Math.sqrt(tags.length);
      for (const t of tags) tagWeights[t] += per;
    }

    const fv = facetValue(e) * d;
    if (e.facet && fv !== 0) {
      const s = (facetStats[e.facet] ||= { pos: 0, neg: 0 });
      if (fv > 0) s.pos += fv;
      else s.neg += -fv;
    }

    if (taste > 0) {
      if (e.venue) {
        const key = e.venue.trim().toLowerCase();
        const cur = venueScore.get(key) || { name: e.venue.trim(), score: 0 };
        cur.score += taste;
        venueScore.set(key, cur);
      }
      if (e.source) sourceScore.set(e.source, (sourceScore.get(e.source) || 0) + taste);
    }
    if (e.action === 'dismissed' && e.reason === 'not_my_type' && e.title) avoidTitles.push(e.title);

    if (typeof e.distanceKm === 'number') {
      if (e.action === 'dismissed' && e.reason === 'too_far') {
        distanceToleranceKm = Math.max(10, Math.min(distanceToleranceKm, e.distanceKm * 0.8));
      } else if (isPositive(e) && e.distanceKm > distanceToleranceKm) {
        distanceToleranceKm = Math.min(MAX_DISTANCE_KM, e.distanceKm);
      }
    }
  }

  for (const t of TAGS) tagWeights[t] = Math.round(clip(tagWeights[t], -MAX_TAG_WEIGHT, MAX_TAG_WEIGHT) * 100) / 100;

  return {
    tagWeights,
    facetStats,
    distanceToleranceKm: Math.round(distanceToleranceKm),
    feedbackCount: entries.length,
    memory: {
      venues: [...venueScore.values()].sort((a, b) => b.score - a.score).slice(0, 10).map((v) => v.name),
      sources: [...sourceScore.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([s]) => s),
      avoidTitles: avoidTitles.slice(-8),
    },
  };
}

// Posterior mean of "events from this facet get a positive reaction", pulled
// toward the facet's prior while there's little evidence.
function facetUtility(facet, facetStats = {}) {
  const prior = typeof facet.prior === 'number' ? facet.prior : 0.5;
  const s = facetStats[facet.id] || { pos: 0, neg: 0 };
  return (prior * FACET_PRIOR_STRENGTH + s.pos) / (FACET_PRIOR_STRENGTH + s.pos + s.neg);
}

// Which facets get one of the `budget` grounded calls for a search area.
// Thompson-style: each facet's utility is perturbed by noise that shrinks as
// evidence grows, so a facet the user ignores slowly loses its slot but still
// gets an occasional chance, and an unproven one gets explored. Facets marked
// `always` (the wildcard) always run. rng is injectable for tests.
function planFacets(facets, facetStats = {}, { budget = 7, rng = Math.random } = {}) {
  const always = facets.filter((f) => f.always);
  const rest = facets
    .filter((f) => !f.always)
    .map((f) => {
      const s = facetStats[f.id] || { pos: 0, neg: 0 };
      const spread = 0.35 / Math.sqrt(1 + s.pos + s.neg);
      return { f, sample: facetUtility(f, facetStats) + (rng() - 0.5) * 2 * spread };
    })
    .sort((a, b) => b.sample - a.sample);
  const slots = Math.max(0, budget - always.length);
  return [...rest.slice(0, slots).map((r) => r.f), ...always];
}

function appendFeedback(list, entries) {
  const next = [...(Array.isArray(list) ? list : []), ...entries];
  return next.length > MAX_FEEDBACK ? next.slice(next.length - MAX_FEEDBACK) : next;
}

// Feedback entries implied by a status change on a saved event.
function entriesForStatusChange(event, previousStatus, nextStatus, { reason, now } = {}) {
  if (previousStatus === nextStatus) return [];
  if (nextStatus === 'interested' && previousStatus === undefined) return [feedbackEntry(event, 'save', { now })];
  if (nextStatus === 'going') return [feedbackEntry(event, 'going', { now })];
  if (nextStatus === 'visited') return [feedbackEntry(event, 'visited', { now })];
  if (nextStatus === 'dismissed') return [feedbackEntry(event, 'dismissed', { reason, now })];
  return [];
}

module.exports = {
  DISMISS_REASONS,
  computeLearning,
  facetUtility,
  planFacets,
  feedbackEntry,
  entriesForStatusChange,
  appendFeedback,
  tasteValue,
  BASE_DISTANCE_KM,
};
