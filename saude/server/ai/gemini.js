// Thin Gemini generateContent client — plain fetch, no SDK, same shape as
// event-scout/server/ai/geminiClient.js (the suite shares no code, so this is a copy).
//
// Key resolution (never stored in data.json, never sent to the browser):
//   1. GEMINI_API_KEY in saude/server/.env (or the process env)
//   2. GEMINI_API_KEY in event-scout/server/.env — the suite's one Google key
//      (path overridable with GEMINI_ENV_FALLBACK).
const fs = require('fs');
const path = require('path');

const MODEL = process.env.GEMINI_MODEL || 'gemini-flash-latest';
const apiUrl = (model) => `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;

class GeminiNotConfiguredError extends Error {}
class GeminiApiError extends Error {
  constructor(message, { status, body } = {}) {
    super(message);
    this.status = status;
    this.body = body;
  }
}

function readEnvKey(file) {
  try {
    const text = fs.readFileSync(file, 'utf8');
    const m = text.match(/^\s*GEMINI_API_KEY\s*=\s*"?([^"\n#]+)"?\s*$/m);
    return m ? m[1].trim() : null;
  } catch {
    return null;
  }
}

function resolveKey() {
  if (process.env.GEMINI_API_KEY) return { key: process.env.GEMINI_API_KEY, source: 'saude/.env' };
  if (process.env.NODE_ENV === 'test') return { key: null, source: null };
  const fallback = process.env.GEMINI_ENV_FALLBACK || path.join(__dirname, '..', '..', '..', 'event-scout', 'server', '.env');
  const key = readEnvKey(fallback);
  return key ? { key, source: 'event-scout/.env' } : { key: null, source: null };
}

async function generateContent(apiKey, body, { timeoutMs = 120000, model = MODEL } = {}) {
  if (!apiKey) throw new GeminiNotConfiguredError('Gemini API key not found');
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(apiUrl(model), {
      method: 'POST',
      headers: { 'x-goog-api-key': apiKey, 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    const raw = await res.text();
    if (!res.ok) throw new GeminiApiError(`Gemini API ${res.status}: ${raw.slice(0, 300)}`, { status: res.status, body: raw });
    return JSON.parse(raw);
  } catch (err) {
    if (err?.name === 'AbortError') throw new GeminiApiError(`Gemini API did not answer in ${Math.round(timeoutMs / 1000)}s`, { status: 408 });
    throw err;
  } finally {
    clearTimeout(timeout);
  }
}

const responseText = (data) => (data.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join('');

function usageOf(data) {
  const u = data.usageMetadata || {};
  return {
    inputTokens: u.promptTokenCount || 0,
    outputTokens: (u.candidatesTokenCount || 0) + (u.thoughtsTokenCount || 0),
  };
}

/** Grounding sources ({title, url}) from a google_search response, deduped. */
function groundingSources(data) {
  const chunks = data.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
  const seen = new Set();
  const out = [];
  for (const c of chunks) {
    const url = c.web?.uri;
    if (!url || seen.has(url)) continue;
    seen.add(url);
    out.push({ title: c.web.title || url, url });
  }
  return out.slice(0, 8);
}

/** Transient = worth a bounded retry inside one attempt. */
function isTransient(err) {
  const s = err instanceof GeminiApiError ? err.status : null;
  return s === 408 || s === 429 || (s != null && s >= 500);
}

function parseJson(text) {
  const cleaned = text.trim().replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start !== -1 && end > start) return JSON.parse(cleaned.slice(start, end + 1));
    throw new Error('Gemini answer was not valid JSON');
  }
}

module.exports = {
  MODEL,
  resolveKey,
  generateContent,
  responseText,
  usageOf,
  groundingSources,
  isTransient,
  parseJson,
  GeminiNotConfiguredError,
  GeminiApiError,
};
