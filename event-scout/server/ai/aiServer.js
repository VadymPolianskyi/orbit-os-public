// Client for ai-server (../../ai-server), the suite's one place that talks to OpenAI and
// keeps the monthly budget. Used by the OpenAI event search and, without Gemini, curation.
const { parseEventsJson } = require('./geminiClient');

const baseUrl = () => process.env.AI_URL || 'http://127.0.0.1:8752';

const MESSAGES = {
  NOT_CONFIGURED: 'OpenAI não configurada (OPENAI_API_KEY no ai-server)',
  BUDGET: 'Limite mensal de gastos com a OpenAI atingido',
};

// { configured } — false as well when ai-server isn't running: this source is optional.
async function status({ timeoutMs = 2000 } = {}) {
  try {
    const res = await fetch(`${baseUrl()}/internal/status`, { signal: AbortSignal.timeout(timeoutMs) });
    const body = res.ok ? await res.json() : {};
    return { configured: body.configured === true };
  } catch {
    return { configured: false };
  }
}

// → the JSON array in the model's answer. webSearch: { city, region, maxCalls }.
async function completeJson({ label, instructions = '', input, maxOutputTokens, webSearch }) {
  const res = await fetch(`${baseUrl()}/internal/complete`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ label, instructions, input, maxOutputTokens, webSearch }),
    signal: AbortSignal.timeout(170000),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(MESSAGES[body.error] || `OpenAI: ${body.error || `HTTP ${res.status}`}`);
  return parseEventsJson(body.text);
}

module.exports = { status, completeJson };
