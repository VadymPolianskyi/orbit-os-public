// OpenAI Responses API over plain fetch (no SDK, like the suite's other AI clients).
// Knows prices, so every call can be costed before (worst case) and after (real usage).

const DEFAULT_MODEL = 'gpt-6-luna';

// US$ per 1M tokens, standard tier, from developers.openai.com/api/docs/pricing (2026-12-22).
const PRICES = {
  'gpt-6-luna': { in: 0.1, cached: 0.01, out: 0.5 },
  'gpt-5.6-luna': { in: 0.2, cached: 0.02, out: 1.2 },
  'gpt-5.4-mini': { in: 0.75, cached: 0.075, out: 4.5 },
  'gpt-6.1-terra': { in: 1, cached: 0.05, out: 5 },
  'gpt-5.6-terra': { in: 2, cached: 0.2, out: 12 },
};
// A model missing from the table is costed high, so the budget stops early, never late.
const UNKNOWN_PRICE = { in: 5, cached: 5, out: 30 };
const WEB_SEARCH_USD = 0.01; // per call
const SEARCH_TOKENS_PER_CALL = 20000; // worst-case page text fed back to the model per search

const priceOf = (model) => PRICES[model] || UNKNOWN_PRICE;

/** What the call really cost, from the usage OpenAI reports. */
function costUsd(model, usage, searches = 0) {
  const p = priceOf(model);
  const input = usage?.input_tokens || 0;
  const cached = Math.min(input, usage?.input_tokens_details?.cached_tokens || 0);
  const output = usage?.output_tokens || 0; // includes reasoning tokens
  return ((input - cached) * p.in + cached * p.cached + output * p.out) / 1e6 + searches * WEB_SEARCH_USD;
}

/** The most a call can cost. Tokens are over-counted (3 characters each) on purpose. */
function worstCaseUsd(model, { chars, maxOutputTokens, maxSearches = 0 }) {
  const p = priceOf(model);
  const input = chars / 3 + maxSearches * SEARCH_TOKENS_PER_CALL;
  return (input * p.in + maxOutputTokens * p.out) / 1e6 + maxSearches * WEB_SEARCH_USD;
}

class OpenAiError extends Error {
  /** kind: invalid_key | quota | rate | timeout | truncated | refused | upstream */
  constructor(kind, message, { cost } = {}) {
    super(message);
    this.kind = kind;
    this.cost = cost; // US$ already spent although there is no answer
  }
}

function errorKind(status, body) {
  if (status === 401 || status === 403) return 'invalid_key';
  if (status === 429) return /insufficient_quota|billing/i.test(body) ? 'quota' : 'rate';
  return 'upstream';
}

/**
 * One call. Returns { text, cost }. `schema` makes the answer strict JSON; `webSearch`
 * ({ city, region, maxCalls }) lets the model search the web, at most maxCalls times.
 */
async function complete(cfg, { instructions, input, schema, maxOutputTokens, effort = 'low', webSearch, timeoutMs = 60000 }) {
  const body = {
    model: cfg.model,
    instructions,
    input,
    max_output_tokens: maxOutputTokens,
    reasoning: { effort },
    store: false, // OpenAI keeps no copy to list or reuse later
  };
  if (schema) body.text = { format: { type: 'json_schema', name: 'answer', strict: true, schema } };
  if (webSearch) {
    body.tools = [
      {
        type: 'web_search',
        search_context_size: 'low',
        user_location: { type: 'approximate', country: 'BR', city: webSearch.city, region: webSearch.region, timezone: 'America/Sao_Paulo' },
      },
    ];
    body.tool_choice = 'required';
    body.max_tool_calls = webSearch.maxCalls;
  }

  let res;
  let raw;
  try {
    res = await (cfg.fetchImpl || fetch)(`${cfg.baseUrl}/responses`, {
      method: 'POST',
      headers: { authorization: `Bearer ${cfg.apiKey}`, 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
    raw = await res.text();
  } catch (err) {
    if (err?.name === 'TimeoutError' || err?.name === 'AbortError') throw new OpenAiError('timeout', 'OpenAI did not answer in time');
    throw new OpenAiError('upstream', `OpenAI unreachable: ${err.message}`);
  }
  if (!res.ok) {
    // Never the body itself: an invalid-key answer quotes part of the key.
    throw new OpenAiError(errorKind(res.status, raw), `OpenAI answered ${res.status}`, { cost: 0 });
  }
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    throw new OpenAiError('upstream', 'OpenAI answered something that is not JSON');
  }

  const output = Array.isArray(data.output) ? data.output : [];
  const searches = output.filter((o) => o.type === 'web_search_call').length;
  const cost = costUsd(cfg.model, data.usage, searches);
  const parts = output.filter((o) => o.type === 'message').flatMap((o) => o.content || []);
  const refusal = parts.find((c) => c.type === 'refusal');
  if (refusal) throw new OpenAiError('refused', 'The model declined to answer', { cost });
  if (data.status === 'incomplete' && schema) throw new OpenAiError('truncated', 'The answer was cut off', { cost });
  const text = parts.filter((c) => c.type === 'output_text').map((c) => c.text).join('');
  if (!text.trim()) throw new OpenAiError('upstream', 'OpenAI answered with no text', { cost });
  return { text, cost };
}

module.exports = { complete, costUsd, worstCaseUsd, OpenAiError, DEFAULT_MODEL, PRICES };
