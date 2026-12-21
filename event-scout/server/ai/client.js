// Thin wrapper around the Anthropic Messages API — plain fetch, no SDK, matching
// this backend's existing style (see server/sources/*.js). Requires
// ANTHROPIC_API_KEY in the environment (see server/.env.example); callers should
// treat a missing key as an expected, recoverable state (AI features are optional),
// not a startup failure.
const MODEL = 'claude-haiku-4-5-20251001'; // cheap/fast — good enough for a short classification+summary task
const API_URL = 'https://api.anthropic.com/v1/messages';

class AiNotConfiguredError extends Error {}

async function callClaude(prompt, { maxTokens = 300 } = {}) {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) throw new AiNotConfiguredError('ANTHROPIC_API_KEY não configurada no servidor');

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20000);
  try {
    const res = await fetch(API_URL, {
      method: 'POST',
      headers: {
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: maxTokens,
        messages: [{ role: 'user', content: prompt }],
      }),
      signal: controller.signal,
    });
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      throw new Error(`Anthropic API respondeu ${res.status}: ${body.slice(0, 200)}`);
    }
    const data = await res.json();
    const text = data.content?.[0]?.text;
    if (!text) throw new Error('Resposta da Anthropic API sem conteúdo de texto');
    return text;
  } finally {
    clearTimeout(timeout);
  }
}

module.exports = { callClaude, AiNotConfiguredError };
