# ai-server — the suite's one door to OpenAI (port 8752)

Small AI helpers inside the apps, on a small budget. Long conversations belong in ChatGPT itself,
which already reads Orbit through `mcp-server`; this server only backs short, in-place help.

## Design

1. **Rules first, AI second.** Everything that can be computed is computed in the browser, free and
   always visible: Finança's forecast and plan checks, the market mood, portion advice. The AI gets
   those same figures and adds judgement, only when someone presses a button.
2. **Never on a timer, never on page load.** Opening a page reads the saved answer (`/__ai/last`),
   which costs nothing.
3. **Three brakes on cost.** A cheap model with short answers; an unchanged question about unchanged
   data returns the saved answer; and a hard monthly budget (`AI_MONTHLY_BUDGET_USD`, default 3)
   checked against each call's *worst case* before it is made. Plus `AI_DAILY_LIMIT` per person.
4. **Facts in, no identity.** Apps send neutral figures (`*Facts()` functions, each tested for what
   it leaves out): no names, banks, wallets, documents or notes. Requests use `store: false`.

| Where | Free rules | On a click | Typical cost |
|---|---|---|---|
| Finança `/advisor` | month forecast, plan vs. really spent, spikes, repeated small spends | review, questions | US$0.001 |
| Investments `/advisor` | concentration, balance, losers, pace, fear & greed | review, news digest, questions | US$0.001 |
| Fitness `/coach` | which portions bigger or smaller | review, questions | US$0.001 |
| Saúde `/perguntar` | allergy, condition, interaction and dose checks on every suggestion | questions | US$0.002 |
| Event Scout search | — | up to 2 web-search calls per research | up to US$0.09 |

Prices (`openai.js` `PRICES`, checked 2026-12-22 on developers.openai.com/api/docs/pricing):
`gpt-6-luna` US$0.10 in / 0.50 out per million tokens, web search US$10 per 1,000. A model missing
from the table is costed high, so the budget stops early rather than late: add its price when you
change `OPENAI_MODEL`.

## Files

- `server.js`: routes, identity (`Remote-User`/`Remote-Email` from `TRUSTED_PROXIES` only, like
  sync-server; `DEV_USER` in dev), validation, budget.
- `tasks.js`: every prompt and answer schema. An app sends a task name, never a prompt.
- `openai.js`: the Responses API call, prices, error codes. No SDK.
- `store.js`: `data/` (gitignored; `/opt/orbit/data/ai`): spending per month and saved reviews.
  Finance and investment reviews are shared, fitness ones per person. **Questions are never saved,
  and nothing about health is ever written to disk or logged.**
- `people.js`: copy of sync-server's.

## API

- `GET /__ai/status`, `GET /__ai/last/:task?lang=`, `POST /__ai/run {task, facts, question?, history?, lang, refresh?}`.
- `POST /internal/complete`, `GET /internal/status`: event-scout's server only. Caddy never routes
  `/internal`, and a request with an `Origin` header (a browser) is refused.
- Errors are codes (`NOT_CONFIGURED` 503, `BUDGET` 402, `DAILY_LIMIT` 429, others 502); each app
  words them in `src/ai/errorText.ts`.

## Client side

`src/ai/` is **identical in Finança, Investments and Fitness**, like `src/sync/`: edit one, copy to
the others. Saúde has only `aiClient.ts`, `errorText.ts` and `AiUsage.tsx`, also identical.
`src/i18n/dict/ai.ts` is identical in all four.

## Run and test

`npm run dev` (as Vadym; key from `.env`, see `.env.example`), `npm test` (OpenAI is faked).
`AI_PORT` points an app's Vite proxy at another port, `AI_URL` does it for event-scout's server, and
`OPENAI_BASE_URL` points this server at a stand-in OpenAI.

To add a feature: a task in `tasks.js`, a tested `*Facts()` in the app, and `runAi()` on a click.
