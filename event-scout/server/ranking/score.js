// Deterministic relevance score (0–100) for one event, recomputed on every
// GET /api/events from the current learning state — so a save or a dismiss
// re-ranks everything immediately, with no new (paid) search.
//
//   score = 0.5 · fit + 0.5 · learned      (just `learned` when there's no fit)
//
// - fit: the curation model's 0–100 judgement of this event against the taste
//   profile (ai/curate.js) — good at nuance ("a samba roda by the sea at sunset").
// - learned: built only from what the user actually did — tag weights, how
//   well this event's search facet has performed, distance vs. the learned
//   tolerance, free bonus, and whether we have a real page and a photo.
const { normalizeTags } = require('./tags');
const { facetUtility, BASE_DISTANCE_KM } = require('./learning');

// Worth a trip even beyond the everyday distance tolerance.
const DESTINATION_TAGS = ['festival', 'big_show'];
const REGIONAL_LIMIT_KM = 150;

const clamp = (v, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, v));

function learnedScore(event, learning, facetsById = {}) {
  const weights = learning?.tagWeights || {};
  const tags = normalizeTags(event.tags);
  const w = tags.map((t) => weights[t] ?? 0);

  let learned = 45; // untagged: slightly below neutral, we know nothing about it
  if (w.length > 0) {
    const avg = w.reduce((a, b) => a + b, 0) / w.length;
    const max = Math.max(...w);
    learned = 50 + 14 * (0.6 * avg + 0.4 * max);
    if (Math.min(...w) <= -2) learned -= 15; // one strongly disliked tag is close to a veto
  }

  const facet = event.facet && facetsById[event.facet];
  if (facet) learned += (facetUtility(facet, learning?.facetStats) - 0.5) * 20;

  if (typeof event.distanceKm === 'number') {
    const tolerance = learning?.distanceToleranceKm ?? BASE_DISTANCE_KM;
    const destination = tags.some((t) => DESTINATION_TAGS.includes(t));
    if (destination) {
      if (event.distanceKm > REGIONAL_LIMIT_KM) learned -= Math.min(25, (event.distanceKm - REGIONAL_LIMIT_KM) / 4);
    } else if (event.distanceKm > tolerance) {
      learned -= Math.min(25, (event.distanceKm - tolerance) / 4);
    }
  }

  if ((event.price?.isFree || tags.includes('free')) && (weights.free ?? 0) >= 0) learned += 3;
  if (typeof event.url === 'string' && !event.url.startsWith('https://www.google.com/search')) learned += 3;
  if (event.imageUrl) learned += 2;

  return clamp(learned);
}

function scoreEvent(event, learning, facetsById) {
  const learned = learnedScore(event, learning, facetsById);
  const fit = typeof event.fit === 'number' && Number.isFinite(event.fit) ? clamp(event.fit) : null;
  const score = Math.round(fit === null ? learned : 0.5 * fit + 0.5 * learned);
  const weights = learning?.tagWeights || {};
  // The tags that make this event "yours" — shown as chips on the card.
  const matchTags = normalizeTags(event.tags)
    .filter((t) => (weights[t] ?? 0) >= 1)
    .sort((a, b) => (weights[b] ?? 0) - (weights[a] ?? 0))
    .slice(0, 3);
  return { score, matchTags };
}

function rankEvents(events, learning, facetsById) {
  return events.map((e) => ({ ...e, ...scoreEvent(e, learning, facetsById) }));
}

module.exports = { scoreEvent, rankEvents, learnedScore };
