import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import request from 'supertest';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const { createApp, configFromEnv } = require('../server.js');
const { parsePeople } = require('../people.js');
const { costUsd, worstCaseUsd } = require('../openai.js');

const people = parsePeople('vadym|Vadym Example|vadym;joyce|Joyce Example|joyce');
const REVIEW = { summary: 'Fine.', points: [] };

let dataDir;
let fetchImpl;
let clock;

const reply = (value, over = {}) => ({
  ok: true,
  status: 200,
  text: async () =>
    JSON.stringify({
      status: 'completed',
      output: [{ type: 'message', content: [{ type: 'output_text', text: typeof value === 'string' ? value : JSON.stringify(value) }] }],
      usage: { input_tokens: 1000, output_tokens: 500 },
      ...over,
    }),
});
const build = (over = {}) => createApp({ dataDir, people, apiKey: 'test-key', fetchImpl, now: () => clock, ...over });
const run = (app, body, who = 'vadym') => request(app).post('/__ai/run').set('Remote-User', who).send({ task: 'finance.review', facts: { a: 1 }, lang: 'en', ...body });
const sent = (i = 0) => JSON.parse(fetchImpl.mock.calls[i][1].body);

beforeEach(() => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'orbit-ai-'));
  fetchImpl = vi.fn(async () => reply(REVIEW));
  clock = new Date('2026-12-22T15:00:00Z');
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
  fs.rmSync(dataDir, { recursive: true, force: true });
});

describe('cost', () => {
  it('prices fresh, cached and output tokens and searches', () => {
    expect(costUsd('gpt-6-luna', { input_tokens: 1e6, output_tokens: 1e6, input_tokens_details: { cached_tokens: 5e5 } }, 2)).toBeCloseTo(0.05 + 0.005 + 0.5 + 0.02);
  });
  it('costs an unknown model high, so the budget stops early', () => {
    const call = { chars: 3000, maxOutputTokens: 1000 };
    expect(worstCaseUsd('some-new-model', call)).toBeGreaterThan(worstCaseUsd('gpt-5.6-terra', call));
  });
});

describe('who may ask', () => {
  it('refuses an unknown person and login headers from an untrusted address', async () => {
    expect((await run(build(), {}, 'stranger')).status).toBe(403);
    expect((await run(build({ trustedProxies: ['172.30.0.10'] }), {})).status).toBe(403);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
  it('keeps /internal away from browsers', async () => {
    const res = await request(build()).post('/internal/complete').set('Origin', 'https://evil.example').send({ label: 'events.search', instructions: 'x', input: 'y' });
    expect(res.status).toBe(403);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

describe('POST /__ai/run', () => {
  it('sends the task prompt, strict JSON and store:false, and returns the parsed answer', async () => {
    const res = await run(build(), { lang: 'pt' });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ cached: false, answer: { result: REVIEW } });
    expect(sent()).toMatchObject({ model: 'gpt-6-luna', store: false, text: { format: { type: 'json_schema', strict: true } } });
    expect(sent().instructions).toContain('português do Brasil');
    expect(sent().input).toContain('{"a":1}');
  });

  it('answers unchanged data from disk, even after a restart, unless a refresh is asked for', async () => {
    await run(build(), {});
    const app = build();
    expect((await run(app, {})).body.cached).toBe(true);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect((await run(app, { refresh: true })).body.cached).toBe(false);
    expect((await run(app, { facts: { a: 2 } })).body.cached).toBe(false);
    expect(fetchImpl).toHaveBeenCalledTimes(3);
  });

  it('makes one call when the same review is asked twice at once', async () => {
    const app = build();
    await Promise.all([run(app, {}), run(app, {})]);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('shares the finance review and keeps the fitness one per person', async () => {
    const app = build();
    await run(app, {});
    await run(app, { task: 'fitness.review' });
    const last = (task, who) => request(app).get(`/__ai/last/${task}?lang=en`).set('Remote-User', who).then((r) => r.body.answer);
    expect(await last('finance.review', 'joyce')).toMatchObject({ result: REVIEW });
    expect(await last('fitness.review', 'joyce')).toBeNull();
    expect(await last('fitness.review', 'vadym')).toMatchObject({ result: REVIEW });
  });

  it('never writes a health question or its answer to disk', async () => {
    fetchImpl.mockResolvedValue(reply({ urgency: 'info', answer: 'SECRET-ANSWER', medicines: [], seeDoctorIf: [], askBack: '' }));
    const res = await run(build(), { task: 'health.ask', question: 'SECRET-QUESTION' });
    expect(res.status).toBe(200);
    const disk = fs.readdirSync(dataDir).map((f) => fs.readFileSync(path.join(dataDir, f), 'utf8')).join('');
    expect(disk).not.toContain('SECRET');
    expect((await request(build()).get('/__ai/last/health.ask').set('Remote-User', 'vadym')).status).toBe(404);
  });

  it('refuses unknown tasks, bad facts and an empty or huge question', async () => {
    const app = build();
    for (const body of [{ task: 'constructor' }, { task: 'nope' }, { facts: null }, { facts: [] }, { facts: { x: 'a'.repeat(31000) } }, { lang: 'uk' }, { task: 'finance.ask', question: ' ' }, { task: 'finance.ask', question: 'a'.repeat(1001) }]) {
      expect((await run(app, body)).status, JSON.stringify(body).slice(0, 60)).toBe(400);
    }
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('trims chat history to the last six turns', async () => {
    const history = Array.from({ length: 10 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', text: `turn-${i}.` }));
    await run(build(), { task: 'finance.ask', question: 'And now?', history });
    expect(sent().input).not.toContain('turn-3.');
    expect(sent().input).toContain('turn-4.');
  });
});

describe('the budget', () => {
  it('stops before a call whose worst case would go past it', async () => {
    const res = await run(build({ budgetUsd: 0.0001 }), {});
    expect(res.status).toBe(402);
    expect(res.body.error).toBe('BUDGET');
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('counts calls still running, so parallel ones cannot overshoot together', async () => {
    let release;
    fetchImpl.mockImplementation(() => new Promise((r) => (release = () => r(reply(REVIEW)))));
    const app = build({ budgetUsd: 0.0025 }); // room for one worst case (~0.0016), not two
    const first = run(app, {}).then((r) => r);
    await vi.waitFor(() => expect(fetchImpl).toHaveBeenCalledTimes(1));
    expect((await run(app, { facts: { b: 1 } })).status).toBe(402);
    release();
    expect((await first).status).toBe(200);
  });

  it('charges the worst case after a timeout, and nothing for a rejected key', async () => {
    const app = build();
    const spent = async () => (await request(app).get('/__ai/status').set('Remote-User', 'vadym')).body.spentUsd;
    fetchImpl.mockResolvedValueOnce({ ok: false, status: 401, text: async () => 'Incorrect API key provided: test-key' });
    const bad = await run(app, {});
    expect(bad.status).toBe(502);
    expect(bad.body).toEqual({ error: 'INVALID_KEY' });
    expect(await spent()).toBe(0);
    fetchImpl.mockRejectedValueOnce(Object.assign(new Error('late'), { name: 'TimeoutError' }));
    expect((await run(app, {})).body.error).toBe('TIMEOUT');
    expect(await spent()).toBeGreaterThan(0.001);
  });

  it('survives a restart and starts again next month', async () => {
    await run(build(), {});
    const status = async () => (await request(build()).get('/__ai/status').set('Remote-User', 'vadym')).body;
    expect((await status()).spentUsd).toBeCloseTo(0.00035);
    clock = new Date('2027-01-01T02:00:00Z'); // still 31 December in Brazil
    expect((await status()).spentUsd).toBeCloseTo(0.00035);
    clock = new Date('2027-01-01T12:00:00Z');
    expect((await status()).spentUsd).toBe(0);
  });

  it('limits each person per day', async () => {
    const app = build({ dailyLimit: 1 });
    await run(app, {});
    expect((await run(app, { facts: { b: 1 } })).body.error).toBe('DAILY_LIMIT');
    expect((await run(app, { facts: { b: 1 } }, 'joyce')).status).toBe(200);
  });
});

describe('answers that are not answers', () => {
  it('reports a cut-off, a refusal and a missing key by name', async () => {
    fetchImpl.mockResolvedValueOnce(reply('{"summary":"Fi', { status: 'incomplete' }));
    expect((await run(build(), {})).body.error).toBe('TRUNCATED');
    fetchImpl.mockResolvedValueOnce(reply('', { output: [{ type: 'message', content: [{ type: 'refusal', refusal: 'no' }] }] }));
    expect((await run(build(), {})).body.error).toBe('REFUSED');
    const res = await run(build({ apiKey: '' }), {});
    expect([res.status, res.body.error]).toEqual([503, 'NOT_CONFIGURED']);
  });
});

describe('POST /internal/complete', () => {
  it('searches the web within a cap and bills each search', async () => {
    fetchImpl.mockResolvedValue(reply('[]', { output: [{ type: 'web_search_call' }, { type: 'web_search_call' }, { type: 'message', content: [{ type: 'output_text', text: '[]' }] }] }));
    const app = build();
    const res = await request(app).post('/internal/complete').send({ label: 'events.search', instructions: 'i', input: 'x', webSearch: { city: 'Florianópolis', region: 'SC', maxCalls: 99 } });
    expect(res.body.text).toBe('[]');
    expect(res.body.costUsd).toBeCloseTo(0.02035);
    expect(sent()).toMatchObject({ max_tool_calls: 6, tools: [{ type: 'web_search', user_location: { city: 'Florianópolis' } }] });
  });
});

describe('configFromEnv', () => {
  it('has safe defaults, and a budget of 0 means nothing is spent', () => {
    expect(configFromEnv({})).toMatchObject({ apiKey: '', budgetUsd: 3, dailyLimit: 40, devUser: null });
    expect(configFromEnv({ AI_MONTHLY_BUDGET_USD: '' }).budgetUsd).toBe(3);
    expect(configFromEnv({ AI_MONTHLY_BUDGET_USD: '0' }).budgetUsd).toBe(0);
  });
});
