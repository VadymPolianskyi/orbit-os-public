// Thin wrapper around the Gemini generateContent API with Google Search
// grounding enabled — plain fetch, no SDK, matching this backend's existing
// AI-client style (see ai/client.js for Anthropic). The API key is passed in
// by the caller rather than read from process.env here, because it's
// resolved from GEMINI_API_KEY (server/.env) with the in-app Settings key as
// a fallback — see resolveGeminiKey() in server.js.
//
// Deliberately does NOT set responseMimeType/responseSchema: combining
// structured-output config with the google_search tool is unsupported by the
// API for the 2.5 model family as of writing this. Instead the prompt
// enforces "JSON array only" and the caller parses text defensively — the
// same pattern ai/eventNote.js already uses for Claude.
//
// Model is the "-latest" alias, not a pinned snapshot (e.g. "gemini-2.5-flash")
// — Google periodically retires pinned snapshots for new API keys/projects
// ("this model is no longer available to new users") while the alias keeps
// resolving to whatever's current. Confirmed via direct testing while
// debugging a real key that got a 404 on the pinned name but 200 here.
const MODEL = 'gemini-flash-latest';
// Image model for the AI illustrations (server/images/illustrate.js).
const IMAGE_MODEL = process.env.GEMINI_IMAGE_MODEL || 'gemini-2.5-flash-image';
const apiUrl = (model) => `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
const { SEARCH_FACETS, FACETS_BY_ID, FACET_IDS } = require('../sources/facets');
const { TAGS } = require('../ranking/tags');

class GeminiNotConfiguredError extends Error {}

// Carries the raw HTTP status + response body so callers (the /api/settings
// test route) can classify *why* it failed instead of just showing raw text.
class GeminiApiError extends Error {
  constructor(message, { status, body } = {}) {
    super(message);
    this.status = status;
    this.body = body;
  }
}

// No "imageUrl" field here on purpose — confirmed via direct testing that the
// model never returns a working one when asked (grounding doesn't surface
// image URLs reliably). Images come from server/images/ instead (event page
// og:image → venue page → Wikimedia Commons → lazily generated illustration).
//
// Taste guidance is NOT hardcoded here any more: it used to say "avoid DJ
// parties", which contradicted the user's own "sunset DJ sets" like. The whole
// taste brief now comes from ranking/profile.js (stated + learned preferences)
// via the user prompt.
function buildSystemInstruction() {
  return `Você é um assistente de pesquisa para o Event Scout, um app brasileiro de descoberta de eventos e atividades locais.
Use a busca do Google para encontrar eventos REAIS e futuros — nunca invente. Busque em múltiplas fontes: sites oficiais
de casas de shows/teatros/museus, shoppings, centros culturais, prefeituras e secretarias de cultura, SESC, universidades,
plataformas de ingresso (Sympla, Eventbrite, Ingresse, Blueticket, Shotgun, Pensa no Evento), páginas de Instagram dos
locais, e sites de notícias/agendas culturais locais. Cruze informações entre fontes diferentes sempre que possível.

Responda SEMPRE E APENAS com um array JSON válido — sem markdown, sem cerca de código (\`\`\`), sem nenhum texto antes ou
depois do array. Cada item do array deve ter exatamente estes campos:
{
  "title": string,
  "kind": "event" | "activity",
  "category": "sports" | "music" | "theater" | "comedy" | "professional" | "government" | "culture" | "tour" | "workshop" | "gastronomy" | "other",
  "tags": string[],
  "venue": string | null,
  "venueUrl": string | null,
  "eventCity": string,
  "distanceKm": number | null,
  "dateLabel": string,
  "startDateISO": string | null,
  "description": string,
  "whyAttend": string | null,
  "url": string | null,
  "isFree": boolean | null,
  "priceLabel": string | null
}
Regras: "kind":"event" = acontece em um horário específico (show, peça, palestra); "activity" = experiência reservável/
recorrente (passeio, oficina, degustação). "tags": de 1 a 6 itens, SOMENTE desta lista: ${TAGS.join(', ')}
(ex.: um show de jazz ao pôr do sol na praia → ["jazz","sunset","sea","outdoor"]; use "free" se for gratuito, "public" se for
promovido pela prefeitura/governo/instituição pública, "romantic" se for um bom programa a dois). "eventCity": a cidade onde
o evento acontece de fato. "distanceKm": distância aproximada em km da cidade principal da busca até o evento (0 se for na
própria cidade). "venueUrl": site oficial do local, se souber. "description": 1 a 2 frases concretas sobre o que acontece
(quem se apresenta, o que tem, o clima). "startDateISO" em formato ISO-8601 com fuso (-03:00) se souber o horário,
"YYYY-MM-DD" se souber só a data, ou null se não conseguir determinar. "whyAttend" é uma frase curta (1 linha) explicando por
que vale a pena ir — null se não houver nada especial a destacar. Não repita o mesmo evento duas vezes.

MUITO IMPORTANTE sobre "url": sempre priorize o link ESPECÍFICO da página daquele evento (página de ingresso, matéria,
post, página oficial do evento) — evite a página inicial genérica de uma plataforma (ex: evite "https://www.sympla.com.br/"
sozinho) sempre que um link mais específico estiver disponível nos resultados da busca. Só use a página inicial genérica
como último recurso, quando realmente não houver nenhum link mais específico encontrado na busca para aquele evento.
Copie a URL EXATAMENTE como ela apareceu nos resultados da busca. NUNCA monte, adivinhe ou complete uma URL a partir do
nome do evento (ex: inventar um slug ou um id numérico) — um link inventado leva a uma página "não encontrada". Se não
tiver a URL real da página, use null. Cada link é verificado depois; links quebrados são descartados.`;
}

const MONTHS_PT = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

// "Today" in Brazil, not UTC — after 21:00 local, UTC is already tomorrow.
function localToday(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(now);
}

// Extra queries for the time of year (Brazilian summer = Nov–Feb is high
// season on the SC coast: Natal, Réveillon, summer programming).
function seasonalQueries(monthNum) {
  const q = [];
  if (monthNum === 11 || monthNum === 12) q.push('natal {city} {year} programação', 'réveillon {city} {year}');
  if ([11, 12, 1, 2].includes(monthNum)) q.push('programação de verão {city} {year}');
  return q;
}

// area = { label, primary: {nome, uf}, cities: [{nome, uf}] } — see sources/areas.js.
// ctx = { tasteBrief, memory: {sources} } — see ranking/profile.js + learning.js.
function buildUserPrompt(area, ctx = {}, facetId, now = new Date()) {
  const today = localToday(now);
  const [year, monthNum] = today.split('-').map(Number);
  const month = MONTHS_PT[monthNum - 1];
  const nextMonth = MONTHS_PT[monthNum % 12];
  const { primary } = area;
  const others = area.cities.filter((c) => c.nome !== primary.nome);
  const where = `${primary.nome}/${primary.uf}${others.length ? ` (e também ${others.map((c) => `${c.nome}/${c.uf}`).join(', ')})` : ''}`;
  const isSC = primary.uf.toUpperCase() === 'SC';
  const facet = FACETS_BY_ID[facetId];

  const taste = ctx.tasteBrief?.trim()
    ? `\n\nPerfil de gosto da pessoa (use para decidir o que buscar e o que incluir — nunca invente eventos para agradar):\n${ctx.tasteBrief.trim()}`
    : '';
  const sources = ctx.memory?.sources?.length
    ? `\nFontes que costumam ter eventos bons para essa pessoa (vale conferir): ${ctx.memory.sources.join(', ')}.`
    : '';

  if (!facet) {
    return `Região de busca: ${where}. Data de hoje: ${today}.
Encontre até 25 eventos e atividades reais, públicos, que ainda vão acontecer a partir de hoje, nessa região, nas
próximas ~8 semanas. Priorize diversidade e o que combina com o perfil abaixo.${taste}${sources}`;
  }

  const fill = (q) => q.replace('{city}', primary.nome).replace('{month}', month).replace('{year}', String(year));
  const baseQueries = [...facet.queries, ...(facet.seasonal ? seasonalQueries(monthNum) : [])];
  const queries = [...baseQueries.map(fill), fill(facet.queries[0]).replace(month, nextMonth)];
  const radius = facet.regional
    ? `em cidades a até ~150 km de ${primary.nome}/${primary.uf} — SOMENTE eventos que realmente valham a viagem (grandes,
especiais ou únicos); não inclua eventos pequenos ou rotineiros de outras cidades`
    : `em ${where} ou a até ~30 km`;
  const venueBlock = isSC ? `\n\nEm Santa Catarina, confira especificamente: ${facet.scVenues}` : '';
  return `Região de busca: ${where}. Data de hoje: ${today}.
FOCO DESTA BUSCA: ${facet.focus}.
Encontre até 15 eventos reais e públicos DESTE FOCO que ainda vão acontecer a partir de hoje, nas próximas ~8 semanas,
${radius}. Faça VÁRIAS buscas diferentes antes de responder — por exemplo:
${queries.map((q) => `"${q}"`).join(', ')} — e também procure nas agendas culturais locais, portais de notícias,
plataformas de ingressos e perfis dos locais. Inclua eventos pequenos e gratuitos, não só os mais famosos.
Se realmente não houver nada deste foco, responda com [].${taste}${sources}${venueBlock}`;
}

// A URL that's just a site's root (no path/query/hash) is almost certainly
// the model guessing a platform's homepage rather than citing a real search
// result for this specific event — confirmed via direct testing that this
// happens intermittently regardless of prompt wording. Treated as "no URL"
// rather than shown to the user as if it were the actual event page.
function isGenericUrl(url) {
  if (typeof url !== 'string' || !url.trim()) return true;
  try {
    const u = new URL(url);
    return (u.pathname === '' || u.pathname === '/') && !u.search && !u.hash;
  } catch {
    return true;
  }
}

// If the model's output got cut off mid-array (hit maxOutputTokens before
// finishing), salvage whatever complete event objects made it through instead
// of discarding the whole city's results. Walks the text tracking brace depth
// (string-aware, so braces inside a title/description don't confuse it) and
// finds the last point where a top-level object closed cleanly.
function tryRepairTruncatedArray(text) {
  const start = text.indexOf('[');
  if (start === -1) return null;
  let depth = 0;
  let inString = false;
  let escape = false;
  let lastObjectEnd = -1;
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (escape) escape = false;
      else if (ch === '\\') escape = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') { inString = true; continue; }
    if (ch === '{' || ch === '[') depth++;
    else if (ch === '}' || ch === ']') {
      depth--;
      if (ch === '}' && depth === 1) lastObjectEnd = i;
    }
  }
  if (lastObjectEnd === -1) return null;
  try {
    return JSON.parse(text.slice(start, lastObjectEnd + 1) + ']');
  } catch {
    return null;
  }
}

function parseEventsJson(raw) {
  const cleaned = raw.trim().replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf('[');
    const end = cleaned.lastIndexOf(']');
    if (start !== -1 && end !== -1 && end > start) {
      try {
        return JSON.parse(cleaned.slice(start, end + 1));
      } catch {
        // fall through to truncation repair below
      }
    }
    const repaired = tryRepairTruncatedArray(cleaned);
    if (repaired) return repaired;
    throw new Error('Resposta da Gemini API não veio em formato JSON válido');
  }
}

async function generateContent(apiKey, body, timeoutMs, model = MODEL) {
  if (!apiKey) throw new GeminiNotConfiguredError('Chave da Gemini API não configurada');

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(apiUrl(model), {
      method: 'POST',
      headers: { 'x-goog-api-key': apiKey, 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    const rawBody = await res.text();
    if (!res.ok) {
      throw new GeminiApiError(`Gemini API respondeu ${res.status}: ${rawBody.slice(0, 300)}`, {
        status: res.status,
        body: rawBody,
      });
    }
    return JSON.parse(rawBody);
  } catch (err) {
    // An AbortError's message ("This operation was aborted") hides the cause.
    if (err?.name === 'AbortError') throw new Error(`Gemini API não respondeu em ${Math.round(timeoutMs / 1000)}s`);
    throw err;
  } finally {
    clearTimeout(timeout);
  }
}

const responseText = (data) => (data.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join('');

// Grounded calls with thinking take ~60s each (measured 2026-11-25: 64s for one
// facet). The old 45s timeout aborted every facet, so research silently saved
// zero events. Keep this comfortably above the observed latency.
const SEARCH_TIMEOUT_MS = 150000;

// Deliberately does NOT set thinkingConfig — tried disabling/capping thinking
// to keep token usage predictable (it otherwise competes with maxOutputTokens
// and can truncate the JSON), but direct A/B testing showed that suppressing
// thinking makes the model dramatically worse at citing real per-event URLs
// (it falls back to guessing platform homepages instead of using its actual
// search results). maxOutputTokens is raised generously instead, which in
// testing kept finishReason at STOP even on "chatty" runs; parseEventsJson's
// truncation-repair is the backstop for the rare case that still isn't enough.
async function callGeminiSearch(area, { apiKey, ctx, facet, maxRetries = 1, timeoutMs = SEARCH_TIMEOUT_MS } = {}) {
  const attempt = async () => {
    const data = await generateContent(
      apiKey,
      {
        systemInstruction: { parts: [{ text: buildSystemInstruction() }] },
        contents: [{ role: 'user', parts: [{ text: buildUserPrompt(area, ctx, facet) }] }],
        tools: [{ google_search: {} }],
        generationConfig: { temperature: 0.2, maxOutputTokens: 16384 },
      },
      timeoutMs
    );
    const text = responseText(data);
    if (!text.trim()) throw new Error('Resposta da Gemini API sem conteúdo de texto');
    return parseEventsJson(text);
  };

  const genericRatio = (items) =>
    items.length === 0 ? 0 : items.filter((e) => isGenericUrl(e.url)).length / items.length;

  // The model's URL grounding is genuinely flaky run-to-run — confirmed via
  // repeated identical calls swinging from ~0% to 100% generic/missing URLs
  // with no code or prompt change between them, and no grounding-citation
  // metadata available from this API/model to ground on deterministically
  // instead. Up to 2 extra attempts, keeping whichever came back with the
  // most real per-event links, is cheap insurance against a bad roll costing
  // a whole city's worth of useful links — bounded so a persistently bad
  // topic/city doesn't balloon latency indefinitely.
  let best = await attempt();
  let bestRatio = genericRatio(best);
  for (let i = 0; i < maxRetries && bestRatio > 0.4; i++) {
    let candidate;
    try {
      candidate = await attempt();
    } catch {
      continue; // one failed attempt shouldn't sink an otherwise-usable result
    }
    const ratio = genericRatio(candidate);
    if (candidate.length > 0 && ratio < bestRatio) {
      best = candidate;
      bestRatio = ratio;
    }
  }
  return best;
}

// Plain (non-grounded) JSON call — used by curation and reflection, which only
// reason over data we already have, so no Google Search (and no grounding fee).
async function callGeminiJson(apiKey, { system, prompt, temperature = 0.3, maxOutputTokens = 16384, timeoutMs = 120000 }) {
  const data = await generateContent(
    apiKey,
    {
      ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: { temperature, maxOutputTokens, responseMimeType: 'application/json' },
    },
    timeoutMs
  );
  const text = responseText(data);
  if (!text.trim()) throw new Error('Resposta da Gemini API sem conteúdo de texto');
  return parseEventsJson(text);
}

// One illustration from the image model — returns { mimeType, data: Buffer }.
async function generateImage(apiKey, prompt, { timeoutMs = 90000 } = {}) {
  const data = await generateContent(
    apiKey,
    {
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: { responseModalities: ['IMAGE'], imageConfig: { aspectRatio: '16:9' } },
    },
    timeoutMs,
    IMAGE_MODEL
  );
  const part = (data.candidates?.[0]?.content?.parts || []).find((p) => p.inlineData?.data);
  if (!part) throw new Error('Gemini não retornou imagem');
  return { mimeType: part.inlineData.mimeType || 'image/png', data: Buffer.from(part.inlineData.data, 'base64') };
}

// Minimal grounded call used purely to validate that a key works end-to-end —
// including permission to use Google Search grounding specifically, which (per
// Google's docs) can be gated separately from plain text generation: a key
// can generate plain text fine but 429/403 the moment google_search is added,
// if the underlying Cloud project has no billing account linked. Trivial
// prompt + tiny token budget so this is cheap to call from the Settings UI.
async function testGeminiAccess(apiKey) {
  await generateContent(
    apiKey,
    {
      contents: [{ role: 'user', parts: [{ text: 'What is the capital of Brazil? Answer in one word.' }] }],
      tools: [{ google_search: {} }],
      generationConfig: { maxOutputTokens: 32 },
    },
    20000
  );
}

// Turns a raw GeminiApiError into a message + actionable hint a non-technical
// user can act on, using the optional Google Cloud project id (if the user
// entered one in Settings) to build direct deep links.
function classifyGeminiError(err, projectId) {
  const status = err instanceof GeminiApiError ? err.status : null;
  const body = err instanceof GeminiApiError ? err.body || '' : '';

  if (status === 400 && /API_KEY_INVALID|API key not valid/i.test(body)) {
    return {
      code: 'invalid_key',
      message: 'Chave inválida — confira se ela foi copiada corretamente.',
      links: [{ label: 'Ver/criar chaves no Google AI Studio', url: 'https://aistudio.google.com/app/apikey' }],
    };
  }

  if (status === 403 && /SERVICE_DISABLED|has not been used in project|is disabled/i.test(body)) {
    return {
      code: 'api_not_enabled',
      message: 'A "Generative Language API" não está ativada no projeto do Google Cloud associado a esta chave.',
      links: projectId
        ? [{
            label: 'Ativar a API neste projeto',
            url: `https://console.cloud.google.com/apis/library/generativelanguage.googleapis.com?project=${encodeURIComponent(projectId)}`,
          }]
        : [{ label: 'Ativar a Generative Language API', url: 'https://console.cloud.google.com/apis/library/generativelanguage.googleapis.com' }],
    };
  }

  if (status === 429 && /RESOURCE_EXHAUSTED|quota|billing/i.test(body)) {
    return {
      code: 'billing_required',
      message:
        'A chave funciona para texto simples, mas a busca no Google (grounding) exige uma conta de faturamento vinculada ao projeto do Google Cloud — o nível gratuito puro não cobre isso.',
      links: projectId
        ? [{
            label: 'Vincular conta de faturamento a este projeto',
            url: `https://console.cloud.google.com/billing/linkedaccount?project=${encodeURIComponent(projectId)}`,
          }]
        : [{ label: 'Configurar faturamento no Google Cloud', url: 'https://console.cloud.google.com/billing' }],
    };
  }

  return {
    code: 'unknown',
    message: err.message || 'Falha desconhecida ao contatar a Gemini API.',
    links: [],
  };
}

module.exports = {
  callGeminiSearch,
  callGeminiJson,
  generateImage,
  generateContent,
  buildSystemInstruction,
  FACETS_BY_ID,
  buildUserPrompt,
  SEARCH_FACETS,
  FACET_IDS,
  localToday,
  testGeminiAccess,
  classifyGeminiError,
  isGenericUrl,
  parseEventsJson,
  GeminiNotConfiguredError,
  GeminiApiError,
};
