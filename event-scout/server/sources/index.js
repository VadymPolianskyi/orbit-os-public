// Adapter registry. Research runs per *search area* (sources/areas.js): a group
// of pinned cities in the same IBGE região imediata. Each source receives the
// area and a ctx ({ geminiApiKey, tasteBrief, memory, facets, useGemini, openaiCalls }) and returns
// Event[] or { events, facets } (per-facet status for the UI).
const { fetchCuratedEvents } = require('./curatedEvents');
const { fetchGeminiEvents } = require('./geminiSearch');
const { fetchOpenAiEvents } = require('./openaiSearch');

const SOURCES = [
  // Grounded Gemini search, one call per planned facet — replaces the old
  // per-site scrapers (see SOURCES.md v9).
  {
    id: 'gemini-search',
    enabled: (ctx) => ctx.useGemini !== false,
    fetch: async (area, ctx) => {
      const { events, facetStatus } = await fetchGeminiEvents(area, ctx?.geminiApiKey, ctx);
      return { events, facets: facetStatus };
    },
  },
  // OpenAI web search: few, remarkable events. Off unless ai-server has a key.
  {
    id: 'openai-search',
    enabled: (ctx) => ctx.openaiCalls > 0,
    fetch: async (area, ctx) => {
      const { events, facetStatus } = await fetchOpenAiEvents(area, ctx);
      return { events, facets: facetStatus };
    },
  },
  // Small hand-maintained list for flagship events (filters itself per city).
  {
    id: 'curated',
    fetch: async (area) => (await Promise.all(area.cities.map((c) => fetchCuratedEvents(c.nome, c.uf)))).flat(),
  },
];

// A source failing (network error, missing API key) doesn't take down the
// others — it's reported per source so the UI can say "Gemini: 18 eventos" /
// "Gemini: falhou" instead of one hard error.
async function researchArea(area, ctx = {}) {
  const results = await Promise.all(
    SOURCES.filter((s) => !s.enabled || s.enabled(ctx)).map(async (source) => {
      try {
        const result = await source.fetch(area, ctx);
        const events = Array.isArray(result) ? result : result.events;
        const facets = Array.isArray(result) ? undefined : result.facets;
        return { source: source.id, ok: true, count: events.length, events, facets };
      } catch (err) {
        return { source: source.id, ok: false, error: err.message, events: [] };
      }
    })
  );
  return {
    events: results.flatMap((r) => r.events),
    sourceStatus: results.map(({ source, ok, count, error, facets }) => ({ source, ok, count, error, facets })),
  };
}

module.exports = { researchArea, SOURCES };
