// Reflection — the "what I've learned about you" step. Every REFLECT_EVERY new
// feedback entries (or on demand from Settings), one plain Gemini call reads
// the recent feedback log and writes a short PT summary of the patterns it
// sees. That text is shown (and editable) in Settings and folded into every
// search + curation prompt via ranking/profile.js — so the search itself, not
// just the ranking, drifts toward what the user actually goes to.
const gemini = require('./geminiClient');
const { TAG_LABELS_PT } = require('../ranking/tags');

const REFLECT_EVERY = 15;
const MAX_ENTRIES = 80;
const MAX_CHARS = 400;

const ACTION_PT = {
  save: 'salvou', unsave: 'desmarcou', going: 'marcou "vou"', visited: 'foi', liked: 'foi e GOSTOU',
  disliked: 'foi e NÃO gostou', dismissed: 'dispensou',
};
const REASON_PT = {
  not_my_type: 'não é o estilo dela', too_far: 'longe demais', bad_date: 'data ruim', already_know: 'já conhece',
  bad_info: 'informação ruim',
};

function feedbackLines(feedback) {
  return feedback.slice(-MAX_ENTRIES).map((f) => {
    const tags = (f.tags || []).map((t) => TAG_LABELS_PT[t] || t).join(', ');
    const reason = f.reason ? ` (motivo: ${REASON_PT[f.reason] || f.reason})` : '';
    const where = [f.venue, typeof f.distanceKm === 'number' && f.distanceKm > 0 ? `${f.distanceKm} km` : null].filter(Boolean).join(', ');
    return `- ${ACTION_PT[f.action] || f.action}${reason}: "${f.title}"${tags ? ` [${tags}]` : ''}${where ? ` — ${where}` : ''}`;
  });
}

function buildReflectionPrompt(feedback, { preferences, previous } = {}) {
  return `Você analisa o comportamento de uma pessoa num app de eventos para entender o gosto dela.

O que ela mesma disse que gosta: ${preferences?.likes || '(nada)'}
O que ela disse que não gosta: ${preferences?.dislikes || '(nada)'}
Resumo anterior do que aprendemos: gosta — ${previous?.likes || '(nenhum)'}; evita — ${previous?.dislikes || '(nenhum)'}

Ações recentes dela (mais recentes por último):
${feedbackLines(feedback).join('\n')}

Responda APENAS com um objeto JSON: {"likes": "...", "dislikes": "..."}
- Em português, cada campo com no máximo ~300 caracteres.
- Descreva PADRÕES concretos que as ações mostram (tipos de evento, clima/ambiente, locais, distância, horários) — não
  repita literalmente o que ela já disse, e não invente nada que as ações não sustentem.
- Atualize o resumo anterior: mantenha o que continua valendo, corrija o que as ações novas contradizem.
- Se não houver sinal suficiente para um campo, devolva "".`;
}

async function reflectOnFeedback(feedback, { apiKey, preferences, previous } = {}) {
  const out = await gemini.callGeminiJson(apiKey, {
    prompt: buildReflectionPrompt(feedback, { preferences, previous }),
    temperature: 0.2,
    maxOutputTokens: 4096,
  });
  const clean = (v) => (typeof v === 'string' ? v.trim().slice(0, MAX_CHARS) : '');
  return { likes: clean(out?.likes), dislikes: clean(out?.dislikes) };
}

module.exports = { reflectOnFeedback, buildReflectionPrompt, REFLECT_EVERY };
