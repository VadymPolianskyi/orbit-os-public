// AI-powered replacement for the old per-site scrapers: grounded Gemini calls
// (live Google Search) per search area, one per planned facet. See SOURCES.md
// v9 for why the scrapers were retired, sources/facets.js for the facets, and
// ranking/learning.js planFacets() for how the facet budget is chosen.
const crypto = require('crypto');
const gemini = require('../ai/geminiClient');
const { isGenericUrl, GeminiNotConfiguredError, FACET_IDS } = gemini;
const { parseDateLabel, parseDateWithRecurringFallback } = require('./dateParser');
const { normalizeTags } = require('../ranking/tags');
const { extractOgImage, safeUrl } = require('../images/ogImage');

const CATEGORY_ENUM = new Set([
  'sports', 'music', 'theater', 'comedy', 'professional', 'government',
  'culture', 'tour', 'workshop', 'gastronomy', 'other',
]);
const KIND_ENUM = new Set(['event', 'activity']);
const MAX_EVENTS = 150; // hard cap per area across all facets, even if the model over-delivers
// Facet calls in flight at once per area. Each grounded call takes ~60s, so
// this decides how many "waves" a research run takes.
const FACET_CONCURRENCY = 4;

function normalizeForId(title) {
  return title.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

// Trust Gemini's own ISO date first (LLMs are reliable at "what date is
// this"); fall back to the same PT-BR label parser + recurring-weekday logic
// every other source already relies on, only if the model's date is
// missing/unparseable/implausibly stale.
function resolveStartDate(raw, now) {
  if (raw.startDateISO) {
    // A bare "YYYY-MM-DD" would parse as UTC midnight — 21:00 the previous
    // day in Brazil. Midday UTC keeps it on the same calendar day (same
    // convention as curatedEvents.js).
    const iso = typeof raw.startDateISO === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.startDateISO.trim())
      ? `${raw.startDateISO.trim()}T12:00:00.000Z`
      : raw.startDateISO;
    const d = new Date(iso);
    if (!isNaN(d.getTime()) && d.getTime() >= now.getTime() - 24 * 60 * 60 * 1000) {
      return d.toISOString();
    }
  }
  return parseDateWithRecurringFallback(raw.dateLabel, raw.title, parseDateLabel, now);
}

const sameCity = (a, b) => normalizeForId(a || '') === normalizeForId(b || '');

// area: { primary: {nome, uf}, cities: [{nome, uf}] } — see sources/areas.js.
// Shared with the OpenAI search, which has its own source name and id prefix.
function mapItem(raw, area, now = new Date(), facet, { source = 'gemini-search', idPrefix = 'gemini-' } = {}) {
  if (!raw || typeof raw.title !== 'string' || !raw.title.trim()) return null;
  const title = raw.title.trim();
  const startDate = resolveStartDate(raw, now);
  // Deterministic (not random) so myEvents/aiNotes — both keyed by event id —
  // stay stable across repeated research runs instead of orphaning on every click.
  const id = idPrefix + crypto.createHash('sha1')
    .update(`${normalizeForId(title)}|${startDate || 'no-date'}`)
    .digest('hex').slice(0, 16);

  // A "generic" URL (bare site root, no path) is the model guessing a
  // platform's homepage rather than citing the real event page — treated the
  // same as no URL at all rather than shown as if it were the actual event.
  const specificUrl = safeUrl(raw.url) && !isGenericUrl(raw.url) ? raw.url : null;
  const venueUrl = safeUrl(raw.venueUrl) || undefined;

  const primary = area.primary;
  const eventCity = typeof raw.eventCity === 'string' && raw.eventCity.trim() ? raw.eventCity.trim() : primary.nome;
  const inArea = area.cities.some((c) => sameCity(c.nome, eventCity));
  const modelDistance = Number(raw.distanceKm);
  const distanceKm = inArea ? 0 : Number.isFinite(modelDistance) && modelDistance >= 0 && modelDistance < 2000 ? Math.round(modelDistance) : undefined;

  const tags = normalizeTags(raw.tags);
  if (raw.isFree === true && !tags.includes('free')) tags.push('free');

  return {
    id,
    source,
    kind: KIND_ENUM.has(raw.kind) ? raw.kind : 'event',
    title,
    // EventItem.url is required and the frontend links on it — never leave it
    // empty; a real search link is at least honest about not having a direct one.
    url: specificUrl || `https://www.google.com/search?q=${encodeURIComponent(`${title} ${eventCity} ${primary.uf}`)}`,
    description: raw.description || undefined,
    whyAttend: raw.whyAttend || undefined,
    venue: raw.venue || undefined,
    venueUrl,
    city: eventCity,
    uf: primary.uf.toUpperCase(),
    distanceKm,
    dateLabel: raw.dateLabel || '',
    startDate,
    category: CATEGORY_ENUM.has(raw.category) ? raw.category : 'other',
    tags,
    facet: facet || undefined,
    price: typeof raw.isFree === 'boolean' ? { isFree: raw.isFree, label: raw.priceLabel || undefined } : undefined,
    fetchedAt: new Date().toISOString(),
  };
}

// One grounded call per planned facet, FACET_CONCURRENCY at a time. A failing
// facet doesn't sink the others; only if every facet fails does the whole
// source fail (with the first error — e.g. a missing key fails them all).
async function searchFacets(area, apiKey, ctx, facetIds) {
  const results = new Array(facetIds.length);
  let next = 0;
  async function worker() {
    while (next < facetIds.length) {
      const i = next++;
      try {
        // Read through the module object (not a destructured binding) so tests
        // can swap callGeminiSearch after this file is loaded.
        const raw = await gemini.callGeminiSearch(area, { apiKey, ctx, facet: facetIds[i], maxRetries: 1 });
        results[i] = { ok: true, facet: facetIds[i], items: Array.isArray(raw) ? raw : [] };
      } catch (err) {
        results[i] = { ok: false, facet: facetIds[i], error: err };
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(FACET_CONCURRENCY, facetIds.length) }, worker));
  if (results.length > 0 && results.every((r) => !r.ok)) throw results[0].error;
  return results;
}

// ctx: { tasteBrief, memory, facets: string[] } — facets defaults to all.
async function fetchGeminiEvents(area, apiKey, ctx = {}) {
  const facetIds = Array.isArray(ctx.facets) && ctx.facets.length ? ctx.facets : FACET_IDS;

  const results = await searchFacets(area, apiKey, ctx, facetIds);
  const now = new Date();
  const seen = new Set();
  const events = [];
  for (const r of results) {
    if (!r.ok) continue;
    for (const item of r.items) {
      const one = mapItem(item, area, now, r.facet);
      if (!one || seen.has(one.id)) continue;
      seen.add(one.id);
      events.push(one);
      if (events.length >= MAX_EVENTS) break;
    }
  }
  const facetStatus = results.map((r) => ({ facet: r.facet, ok: r.ok, count: r.ok ? r.items.length : 0, error: r.ok ? undefined : r.error?.message }));
  return { events, facetStatus };
}

module.exports = { fetchGeminiEvents, GeminiNotConfiguredError, mapItem, resolveStartDate, extractOgImage };
