// Curation pass — runs once per research run, after dedupe. One plain (not
// grounded, so cheap) Gemini call per batch of events, judging each against
// the taste brief (ranking/profile.js):
//   fit       0–100, how much this person would want to go
//   fitReason one PT line: why it fits (or doesn't)
//   vibe      1–2 sensory PT lines, "Imagine: …" — what being there will feel
//             like, because a title alone says too little
//   tags      revised tags from the controlled vocabulary
// fit feeds ranking/score.js (half the score); the rest is shown on the card.
// A failed batch just leaves those events uncurated — ranking still works on
// the learned half alone.
const gemini = require('./geminiClient');
const { TAGS, normalizeTags } = require('../ranking/tags');

const BATCH_SIZE = 35;

function compactEvent(e, key) {
  return {
    id: key,
    title: e.title,
    category: e.category,
    tags: e.tags || [],
    venue: e.venue || null,
    city: e.city,
    distanceKm: e.distanceKm ?? null,
    date: e.dateLabel || e.startDate || null,
    description: e.description || null,
    whyAttend: e.whyAttend || null,
    free: e.price?.isFree ?? null,
  };
}

function buildCurationPrompt(batch, tasteBrief) {
  return `Você é o curador pessoal de eventos de uma pessoa que mora em Santa Catarina. Avalie cada evento abaixo para ELA.

Perfil de gosto:
${tasteBrief}

Eventos (JSON):
${JSON.stringify(batch)}

Responda APENAS com um array JSON, um item por evento, no formato:
[{"id": "e1", "fit": 0-100, "reason": "...", "vibe": "...", "tags": ["..."]}]

Regras:
- "fit": quanto essa pessoa ia querer ir. 90+ = imperdível para ela; 70 = provavelmente gosta; 45 = neutro; abaixo de 25 = não
  combina. Seja criterioso e use a escala inteira — nem tudo é 70.
- "reason": em português, UMA frase curta (até ~18 palavras), concreta, ligando o evento ao gosto dela
  (ex.: "Jazz ao vivo com vista para o mar no fim de tarde — bem o seu estilo.").
- "vibe": em português, 1 a 2 frases sensoriais começando com "Imagine:", descrevendo como vai ser estar lá (lugar, luz, som,
  público, clima). Não invente fatos que contradigam a descrição; se faltar informação, descreva o ambiente provável sem
  afirmar detalhes específicos.
- "tags": revise as tags do evento usando SOMENTE esta lista: ${TAGS.join(', ')}.
- Inclua TODOS os ids recebidos, sem texto fora do array.`;
}

function toFit(v) {
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(0, Math.min(100, Math.round(n))) : null;
}

// Returns { byId: Map<eventId, {fit, fitReason, vibe, tags}>, batches, failedBatches }.
// callJson: another model's JSON call, used instead of Gemini (OpenAI through ai-server).
async function curateEvents(events, { apiKey, tasteBrief, callJson } = {}) {
  const byId = new Map();
  if ((!apiKey && !callJson) || events.length === 0) return { byId, batches: 0, failedBatches: 0 };

  const batches = [];
  for (let i = 0; i < events.length; i += BATCH_SIZE) batches.push(events.slice(i, i + BATCH_SIZE));

  const outcomes = await Promise.all(
    batches.map(async (batch) => {
      const keyToId = new Map(batch.map((e, i) => [`e${i + 1}`, e.id]));
      try {
        const prompt = buildCurationPrompt(batch.map((e, i) => compactEvent(e, `e${i + 1}`)), tasteBrief || '');
        const out = callJson ? await callJson(prompt) : await gemini.callGeminiJson(apiKey, { prompt, temperature: 0.3 });
        for (const item of Array.isArray(out) ? out : []) {
          const id = keyToId.get(String(item?.id));
          if (!id) continue;
          const fit = toFit(item.fit);
          if (fit === null) continue;
          byId.set(id, {
            fit,
            fitReason: typeof item.reason === 'string' && item.reason.trim() ? item.reason.trim() : undefined,
            vibe: typeof item.vibe === 'string' && item.vibe.trim() ? item.vibe.trim() : undefined,
            tags: normalizeTags(item.tags),
          });
        }
        return true;
      } catch (err) {
        console.error(`curation batch failed: ${err.message}`);
        return false;
      }
    })
  );
  return { byId, batches: batches.length, failedBatches: outcomes.filter((ok) => !ok).length };
}

// Merge curation into events (curated tags win when the model returned any).
function applyCuration(events, byId) {
  return events.map((e) => {
    const c = byId.get(e.id);
    if (!c) return e;
    const tags = c.tags.length ? c.tags : e.tags;
    if (e.price?.isFree && tags && !tags.includes('free')) tags.push('free');
    return { ...e, fit: c.fit, fitReason: c.fitReason, vibe: c.vibe, tags };
  });
}

module.exports = { curateEvents, applyCuration, buildCurationPrompt, BATCH_SIZE };
