# Event Scout — Local Events & Activities Finder

This app is one piece of a larger suite — see
`/Users/vpolianskyi/Projects/claude/CLAUDE.md` for the full multi-app map, port list,
and cross-app `postMessage` protocol before touching anything that talks to `hub`.

**Architectural note:** unlike `finance-tracker`/`investment-tracker`/`fitness-tracker`
(pure client-side SPAs, no backend), this app is **split into two independent
processes**: a Vite/React/TS frontend (`src/`, port 5175) and a separate Express
backend (`server/`, port 8745). The frontend never talks to the outside world
directly — its Vite dev server proxies every `/api/*` request to the backend
(`vite.config.ts`, `server.proxy['/api'].target = http://localhost:$BACKEND_PORT`,
default `8745`). In production the backend itself serves the built frontend as static
files (see `server/server.js`'s bottom section) — one process, no proxy needed.

## Quick start

```bash
# Terminal 1 — backend (research + storage)
cd server && npm install && PORT=8745 npm start   # → http://localhost:8745

# Terminal 2 — frontend (proxies /api/* to the backend above)
npm install && PORT=5175 BACKEND_PORT=8745 npm run dev   # → http://localhost:5175
```

Both commands match what `run-all.sh` runs (as `event-scout-api` and `event-scout`
entries) and what `.claude/launch.json` configs of the same names would use. Backend
must be started first (or at least before you hit "Pesquisar eventos") since the
frontend has no fallback if the proxy target isn't listening yet.

## Stack

- **Frontend**: Vite + React 19 + TypeScript + Tailwind CSS v3 + `lucide-react` icons +
  `date-fns`. No state library (Zustand, etc.) — just `useState`/`useMemo` in `App.tsx`,
  no client-side router (single page, tabs are local state, not routes).
- **Backend**: Express 4 + `cors` + `dotenv`. Plain CommonJS (`"type": "commonjs"` in
  `server/package.json`), not ESM like the frontend. No HTML-scraping dependencies
  (`cheerio`/`playwright`) anymore — see § Architecture migration below.
- **Storage**: no database — a single flat JSON file, `server/data.json` (gitignored,
  created on first write), read into an in-memory object on boot and rewritten (via a
  temp-file + atomic rename in `saveData()`) after every mutating request. Same pattern
  as the retired `tracker` app.
- **AI, two independent providers**:
  - **Gemini** (`server/ai/geminiClient.js`) powers event *discovery* — grounded
    Google Search via the Gemini API. Needs a key: `GEMINI_API_KEY` in `server/.env`
    (preferred, takes priority — see `resolveGeminiKey()` in `server.js`), or a
    fallback key entered in the Settings modal. Without a key, "Pesquisar eventos" fails per-source (the UI
    shows "Gemini: falhou", not a hard crash — see `researchCity()` in
    `server/sources/index.js`).
  - **Anthropic** (`server/ai/client.js`) powers the optional per-event AI note (needs
    `ANTHROPIC_API_KEY` in `server/.env`). Without a key configured, routes that need it
    return `503 { error: 'AI_NOT_CONFIGURED' }` and the UI just shows nothing instead of
    failing (see `src/components/EventAiNote.tsx`).

## What it does

Event Scout finds and aggregates local events and activities for a set of
user-pinned Brazilian cities (Florianópolis, SC is pinned by default) so the user
doesn't have to check five different event sites by hand.

1. **Pin cities** (`CityManager.tsx`) via Brazil's public IBGE geography API
   (`src/api/ibge.ts`, called directly from the browser — no backend proxy needed,
   it's CORS-open), with each state's capital offered as a one-click shortcut.
2. **"Pesquisar eventos"** triggers `POST /api/research`. Pinned cities are grouped into
   **search areas** (same IBGE região imediata → searched together). Each area gets a set of
   grounded Gemini **facet** calls chosen by the learning loop. The results are tagged
   (`category`, `kind`, controlled `tags`, `distanceKm`), deduped, given **real photos**
   (event page → venue page → Wikimedia Commons), then **curated** against the user's taste.
   Curation gives each event a `fit`, a `fitReason` and an "Imagine: …" `vibe`. Everything is
   persisted to `data.json`. See § Discovery pipeline.
3. Every event the API returns carries a **0–100 `score`**, recomputed on each read from the
   learned taste (§ Ranking & self-improvement). Tabs:
   - **Para você** (default): top picks split into "Até domingo", "Próximas semanas" and
     "Vale a viagem".
   - **Eventos** and **Atividades**: filterable by category and date, sorted by relevance or
     date, grouped by category with a collapse-past-6 behaviour.
   - **Salvos**: everything you saved.
4. Saving (♥) an event copies it into a separate `myEvents` list with its own status
   lifecycle (`interested` → `going`/`visited`, or `dismissed` *with a reason*), plus a
   "Gostou?" rating after going. Every one of these is a **learning signal**.
5. Cards without a usable photo get a lazily generated, cached **AI illustration** (Gemini
   image model) once they're on screen. Clicking a card opens a detail view with a big
   image, "Como vai ser", why it fits, and a Maps link.
6. An optional **AI note** (Ukrainian, Anthropic-powered) appears in the detail view only,
   when `ANTHROPIC_API_KEY` is set.

## Discovery pipeline (2026-11 rework)

Why: results were not relevant enough. Search facets ignored what the user actually loves
(sea, sunsets, festivals, comedy, jazz, big shows, public events, nearby cities), and nothing
learned from their behaviour. Also, a 45 s timeout on ~60 s grounded calls made every facet
abort, so the 2026-11-07 run saved **zero** events. `SEARCH_TIMEOUT_MS` is now 150 s.

`runResearch()` in `server/server.js`, in order:

1. **Areas**: `sources/areas.js`. `ensureRegionInfo()` caches each pinned city's IBGE
   *região imediata* on its record (`regiaoImediataId`/`regiaoImediataNome`).
   `groupIntoAreas()` merges cities that share one. For example, Florianópolis + São José
   (420001) form one area and Balneário Camboriú (420020) another. A failed lookup makes the
   city its own area. Events carry `cityId` (the area's first pinned city) and `areaCityIds`.
   Unpinning a city keeps its area's events while any city of the area is still pinned.
2. **Facet plan**: `sources/facets.js` defines `SEARCH_FACETS`, each with a `prior`, its own
   focus text, example queries and an SC venue checklist:
   - `music`, `big_shows`, `stage` (comedy/theatre), `sea_sunset`, `festivals_public` (adds
     seasonal Natal/Réveillon/verão queries), `culture`, `activities`
   - `regional`: `once` — only the first area runs it, ~150 km, "worth the trip" only
   - `sports`, `professional`: low priors
   - `explore`: `always` — the wildcard

   `planFacets()` (`ranking/learning.js`) gives each area `FACET_BUDGET` (7) calls,
   Thompson-style: facet utility (prior + feedback) plus noise that shrinks with evidence.
   The first area gets +1 for `regional`. With the 3 default cities that's 15 grounded calls
   (up to 30 with retries).
3. **Search**: `sources/geminiSearch.js` → `fetchGeminiEvents(area, apiKey, ctx)` runs the
   planned facets `FACET_CONCURRENCY` (4) at a time. It returns `{ events, facetStatus }`, and
   the UI says "N de M buscas falharam". Each prompt (`buildUserPrompt(area, ctx, facetId)`)
   includes the **taste brief** (`ranking/profile.js`) and the sources the user liked before.
4. **Dedupe** (id, then fuzzy same-day, then `adoptKnownIds`). A known event keeps the photo
   found last time. "Same day" means the Brazilian calendar day, or less than 12 h apart
   across midnight. A Réveillon at 21:00 on 31/12 is 01/01 in UTC. See
   `sources/eventMatch.js`.
5. **Photos + curation, in parallel**:
   - `images/index.js` `enrichWithImages()`: og:image of the event page → og:image of
     `venueUrl` → Wikimedia Commons venue photo. Logos and placeholders are rejected
     (`isLikelyPlaceholder`). Commons photos keep `imageCredit`, a link to the file page.
   - The event page's photo is used only if the page title shares a word with the event's
     title or venue (`pageMentionsEvent`). Gemini sometimes invents a Sympla link whose
     numeric id belongs to another event; Sympla resolves by id, so the page loads as that
     other event. When the page doesn't mention the event *and* its canonical URL or
     redirect points elsewhere, `url` becomes a Google search and the bad link is kept as
     `brokenUrl`, so later runs keep it replaced.
   - **Every** event's link is opened once per run, including events that already have a
     photo (`sources/linkCheck.js` `isDeadPage`). Dead means: 404/410, a 200 page titled
     "Página não encontrada" / "Evento não encontrado" / "Not Found" / "404", or a redirect
     to `/404` or to the site's home page. A dead link is replaced the same way (Google
     search + `brokenUrl`). A page that can't be judged (timeout, 403/429 bot wall, 5xx) is
     kept: it may work in the browser. On 2026-12-17, 37 of 96 stored real links were dead.
     The search prompt also tells the model to copy URLs exactly and never build one.
     Cards label a search fallback "Buscar no Google" instead of "Ver evento".
   - `ai/curate.js` `curateEvents()`: plain (non-grounded, JSON-mode) Gemini calls in batches
     of 35 → `fit`, `fitReason`, `vibe`, revised `tags`. A failed batch leaves its events
     uncurated; ranking still works.

History: this app used to run six per-site scrapers (`cheerio`) plus keyword
classification. That is all gone, replaced by grounded Gemini search. `SOURCES.md` keeps the
old per-site research as a historical diary (v9 explains the switch); don't treat it as the
current pipeline.

### `server/ai/geminiClient.js` — the Gemini calls
Thin `fetch`-based wrapper around the Gemini `generateContent` API (no SDK, matching
this backend's existing AI-client style), with the `google_search` tool enabled for
live grounding. Key details:

- **Model**: `gemini-flash-latest` — the `-latest` alias, not a pinned snapshot.
  Google periodically retires pinned snapshots for new API keys/projects while the
  alias keeps resolving; confirmed via direct testing that a real key 404'd on a
  pinned name but worked on the alias.
- **No structured output config** (`responseMimeType`/`responseSchema`) — combining
  that with the `google_search` tool is unsupported for the 2.5 model family as of
  writing. Instead `buildSystemInstruction()` enforces "JSON array only, no markdown
  fences" in the prompt, and `parseEventsJson()` parses the response text
  defensively: strips code fences, falls back to slicing between the first `[` and
  last `]`, and as a last resort `tryRepairTruncatedArray()` walks the text tracking
  brace/string depth to salvage whatever complete event objects made it through a
  response that got cut off mid-array (hit `maxOutputTokens` before finishing).
- **`thinkingConfig` is deliberately left unset** — A/B testing showed suppressing
  thinking makes the model dramatically worse at citing real per-event URLs (falls
  back to guessing platform homepages). `maxOutputTokens` is raised generously
  instead as the primary fix for truncation.
- **Retry-on-generic-URLs**: the model's URL grounding is flaky run-to-run (confirmed
  via repeated identical calls swinging from ~0% to 100% generic/missing URLs with no
  code change). `callGeminiSearch()` computes the fraction of generic URLs
  (`isGenericUrl()` — a URL that's just a site root, no path/query/hash) in the
  result; if that ratio is > 0.4, it retries (`maxRetries`, default 1) and keeps whichever attempt had the most real per-event links.
- **Prompt content** (`buildSystemInstruction()`/`buildUserPrompt()`): PT-BR. The system
  instruction holds only the output schema and the URL rules. The schema includes `tags` from
  the vocabulary in `ranking/tags.js`, plus `eventCity`, `distanceKm` and `venueUrl`. Taste is
  **not** hardcoded any more: the old "EVITE festas com DJ" contradicted the user's own
  "sunset DJ sets". It comes from `buildTasteBrief()`:
  - a softened atmosphere brief
  - Settings likes/dislikes
  - the reflection summary
  - top/bottom tags
  - liked venues
  - rejected titles
- **Other calls**: `callGeminiJson()` (plain JSON-mode call, for curation and reflection) and
  `generateImage()` (`GEMINI_IMAGE_MODEL`, default `gemini-2.5-flash-image`, 16:9, ~8 s,
  ~$0.04).
- **Fuzzy same-day dedupe**: facets often report the same event worded differently
  ("La Serva Padrona – Camerata" vs. "Camerata apresenta La Serva Padrona"). See § Dedup
  below.
- **`testGeminiAccess()`/`classifyGeminiError()`** — a minimal grounded call used to
  validate a key end-to-end (grounding specifically can be gated separately from plain
  generation if the underlying Cloud project has no billing linked), plus
  classification of the failure into an actionable Portuguese message + deep link
  (invalid key → AI Studio; API not enabled → Cloud Console API library; billing
  required → Cloud Console billing), using the optional Google Cloud project id if the
  user entered one in Settings. Powers both the Settings modal's "Testar novamente"
  button and the auto-test that runs right after saving a new key.

### `server/sources/geminiSearch.js` — mapping Gemini's output to `EventItem`

`fetchGeminiEvents(area, apiKey, ctx)` calls `callGeminiSearch()` once per planned facet,
then maps each raw item with `mapItem(raw, area, now, facet)`:

- **Date resolution** (`resolveStartDate()`): trusts Gemini's own `startDateISO` first
  if present and not implausibly stale (not more than 24h in the past); otherwise falls
  back to the same PT-BR date-label parser + recurring-weekday logic every source
  already used (`./dateParser.js`'s `parseDateLabel`/`parseDateWithRecurringFallback`).
- **Deterministic ids**: `gemini-` + a SHA-1 hash of normalized title + start date —
  not random — so `myEvents`/`aiNotes` (both keyed by event id) stay stable across
  repeated research runs instead of orphaning every time "Pesquisar eventos" runs again.
- **Generic-URL handling**: a generic URL (`isGenericUrl()`) is treated the same as no URL.
  It falls back to a Google search link built from title + event city + uf.
- **Place**:
  - `city` is the model's `eventCity`; it falls back to the area's main city.
  - `distanceKm` is 0 inside the area, otherwise the model's estimate (dropped if implausible).
  - `venueUrl` is kept only if it's a safe http(s) URL.
- **Tags**: `normalizeTags()` keeps vocabulary tags only (max 8) and adds `free` when
  `isFree`. `facet` records which search found the event; facet learning uses it.
- `MAX_EVENTS = 150` per area is a hard cap even if the model over-delivers.

### `server/sources/openaiSearch.js` — the second engine

OpenAI web search through `ai-server` (`ai/aiServer.js`, `AI_URL`). Gemini goes for breadth, one call
per facet; this one is asked for **few, remarkable, dated** events against the taste brief, over the
best planned facets. At most 2 calls per research with 4 web searches each (`callsFor()`), so up to
about US$0.09 a run.

- Settings → "Who searches" (`settings.searchEngine`): `both` (default), `gemini`, `openai`. With
  `openai`, or with no Gemini key, it also does the curation.
- Optional: no `ai-server` or no key means it is left out and Gemini searches alone. A failed call is
  reported as its own source.
- Items go through the same `mapItem()` (ids `openai-…`, source `openai-search`) and link check. It
  ranks equal to `gemini-search` in dedupe, so of two copies the one with a real link wins.
- Tests: `loadApp({ openai: fake })`; without the fake it is off, so no test can reach a real one.

### `server/sources/curatedEvents.js` and the `manual` source — unchanged

Two sources still exist alongside `gemini-search`:

- **`curated`** (`fetchCuratedEvents`) — the one genuinely hand-maintained list, for
  flagship events whose real source is technically unscrapeable (Cloudflare
  bot-challenge, pure client-rendered SPA with no server content) or otherwise worth
  guaranteeing regardless of what Gemini finds. A small hardcoded `CURATED_EVENTS`
  array, filtered by city/uf match. Update it by hand when something significant
  should always show up.
- **`manual`** — not a registered source in `server/sources/index.js` at all; these are
  events the user quick-adds themselves via `POST /api/manual-events` (see API table
  below), stored separately in `data.manualEvents` and merged into every `/api/events`
  response.

### `server/sources/index.js` — the adapter registry

`researchArea(area, ctx)` runs every registered source for one search area in parallel:
- `gemini-search`: the planned facets
- `curated`: per city of the area

A failing source doesn't take down the others. It's reported per source (`sourceStatus`,
with per-`facets` detail for Gemini), so the UI can say "Gemini: falhou" instead of one
hard error.

### Dedup (`dedupeAcrossSources()` in `server/server.js`, rules in `server/sources/eventMatch.js`)

Called from the `/api/research` handler right after a first id-based pass (the same event
coming back for two areas). It catches the same real event under different ids: two facets
with different wording, or `gemini-search` and `curated`.

`sameEvent(a, b)` needs both of these:

- **Same time.** The same Brazilian calendar day (`localDay()`, São Paulo time, *not*
  `startDate.slice(0, 10)`), or less than 12 h apart across midnight. A Réveillon reported
  at 21:00 local and at "00:00" on 01/01 is one event. The same show on two nights stays
  two.
- **Same act.** Either:
  - **Titles agree:** ≥80% of the shorter title's meaningful words appear in the other.
    When both titles have ≥2 words that name *this* event, generic words (`GENERIC_WORDS`:
    Réveillon, Copa, Santa Catarina, festival…) are left out, so "Copa SC: Figueirense x
    Hercílio Luz" and "… x Joinville" stay apart.
  - **Same venue and city, and the specific words agree** (`sameVenueSameAct`). This is
    for "Shakira no Réveillon de BC" vs "Réveillon 2026/2027: Show de Shakira e Queima de
    Fogos na Praia Central".

Undated events only merge on an exact normalized title. Groups remember every member, so a
third wording can match any earlier one. The survivor is the preferred source
(`SOURCE_PRIORITY = ['gemini-search', 'curated', 'manual']`), then a real page link over a
Google fallback, then the longer description.

**Stable ids across runs** (`adoptKnownIds()` in `server/server.js`, applied right after
dedup): Gemini ids hash title + the *exact* start time, and the model often reports a
slightly different time for the same event from run to run. Any fresh event matching a
saved `myEvents` entry or a previous-run event by normalized title + Brazilian calendar day keeps
that known id, so its saved status and cached AI note stay attached.

## Ranking & self-improvement (`server/ranking/`)

- **`learning.js`**: every save / vou / fui / "Gostou?" / dismiss appends a *snapshot*
  entry to `data.feedback`. The snapshot holds tags, facet, venue, source host, distance
  and title, because the event itself may be gone after the next run.
  - `computeLearning()` derives everything on demand, never stored:
    - `tagWeights` = seed (`SEED_TAG_WEIGHTS`, from what the user told us) + manual nudges
      + decayed signals (90-day half-life), clipped to ±3
    - `facetStats`
    - `distanceToleranceKm`, base 30: "longe demais" lowers it; liking far events raises it
      (max 150)
    - `memory`: liked venues and sources, rejected titles
  - Dismiss reasons matter:
    - only `not_my_type` (or no reason) counts against taste
    - `too_far` affects distance only
    - `bad_info` counts against the facet only
    - `bad_date` / `already_know` just hide the event
  - Undo is real undo: restoring a dismissed event, un-saving, or changing a rating removes
    the earlier entry instead of adding a counter-signal.
- **`score.js`**: `score = 0.5·fit + 0.5·learned` (just `learned` without curation).
  `learned` is built from:
  - tag weights (average plus max)
  - facet utility
  - a distance penalty beyond tolerance (festivals/big shows are exempt up to 150 km)
  - free +3, real page +3, photo +2

  `GET /api/events` and `/api/research` return `score` + `matchTags` on every event, so
  feedback re-ranks immediately with no new search.
- **`ai/reflect.js`**: every `REFLECT_EVERY` (15) new entries (background), or on demand
  from Settings, one Gemini call rewrites `data.learning.learned` {likes, dislikes} in PT.
  This summary is editable in Settings and folded into every search and curation prompt.
- **Settings › "O que aprendi sobre você"** (`src/components/LearningPanel.tsx`) shows:
  - the summary (editable, plus "Atualizar com IA")
  - theme chips with −/+ nudges (`manualTagBias`)
  - each facet's hit rate
  - the distance tolerance
  - "Resetar aprendizado", which keeps saved events

## Images (`server/images/`)

- Real photos are found at research time (see pipeline step 5).
- Pages and photos are fetched with `publicFetch.js`: the addresses come from Gemini's answers and web
  pages, so only public IPs are allowed (checked in the socket's lookup and on every redirect), with a
  size cap. Never `fetch()` such an address directly: the other containers answer without a login.
- **AI illustrations**: `POST /api/events/:id/illustration`, called by `useEventImage`
  (`src/hooks/useEventImage.ts`):
  - triggers when a card without a working photo scrolls into view (IntersectionObserver),
    when the browser fails to load the real photo, or right away in the detail view
  - at most 2 in flight from the page, one request per event id
  - server side: one generation per event, `ILLUSTRATION_DAILY_CAP` (30/day, São Paulo day)
    → 429 `DAILY_CAP`; 503 `GEMINI_NOT_CONFIGURED` without a key
  - files go to `IMAGE_CACHE_DIR` (default `server/image-cache/`, gitignored), served by
    `GET /api/images/:file` (strict filename regex)
  - each event lists its `illustrationUrl` once generated; cards label it "Ilustração IA"
    ("Foto do local" for venue/Commons photos)

## Settings (`src/components/SettingsModal.tsx` + `server`'s `/api/settings*` routes)

Gear icon in the header opens a modal covering everything that used to be
environment-only config:

- **Gemini API key**: the modal shows whether a key is active, where it comes from
  (`geminiApiKeySource`: `'env'` or `'settings'`) and a masked preview (`••••` + last 4
  chars, `maskApiKey()` in `server.js`) — **the raw key never leaves the server**. A
  fallback key can be entered, replaced, or removed (`DELETE
  /api/settings/gemini-api-key`); when the key comes from `.env`, "Remover" is hidden
  and a note explains that `.env` wins. Saving a
  *new* key triggers an automatic test call (`runGeminiTest()` in `server.js`); a
  "Testar novamente" button re-runs it on demand. Test results render as a success/
  warning banner with actionable deep links (see `classifyGeminiError()` above).
- **Google Cloud project id** (optional): never sent to Gemini itself — used only to
  build direct "fix this" links (enable API / link billing) if a test fails.
- **Likes/dislikes preferences** (`EventPreferences`): free-text fields folded into
  every `gemini-search` prompt via `buildUserPrompt()`'s `preferenceBlock` — distinct
  from the hardcoded quality/atmosphere brief baked into the system instruction, which
  applies unconditionally regardless of what the user types here.

Settings persist in `data.settings` inside `data.json` (see `DEFAULT_DATA` in
`server.js`). The Gemini key itself belongs in `server/.env` as `GEMINI_API_KEY`, which
always takes priority; `data.settings.geminiApiKey` is only a fallback for setups with
no `.env`. (The live key used to sit in the git-tracked `data.json`; it was moved to
`.env` and `data.json` was untracked.)

## Per-event AI note (`src/components/EventAiNote.tsx`, Anthropic-powered)

Fetched lazily when the **detail view** (`EventDetailModal`) opens. It used to be fetched
on every card; it moved because the PT `fitReason`/`vibe` from curation now do that job on
the card, and the note needs `ANTHROPIC_API_KEY`, which isn't set by default. `GET
/api/events/:id/ai-note` (`server.js`) checks `data.aiNotes` cache first; on a miss it
calls `generateEventAiNote()` (`server/ai/eventNote.js`), which uses
`server/ai/tasteProfile.js` to build a short taste signal from the user's own
save/dismiss history (`myEvents`) and `server/ai/client.js` to call Claude
(`claude-haiku-4-5-20251001` — cheap/fast, good enough for a short
classification+summary task). Response includes `interesting: boolean | null` (renders
a thumbs-up/down icon) plus a short Ukrainian-language `text`. A `503
{ error: 'AI_NOT_CONFIGURED' }` (no `ANTHROPIC_API_KEY` set) is treated as an expected,
silent state by `EventAiNote.tsx` — not shown as an error, since this is an optional
feature the user may not want configured at all. Any other failure shows a quiet
inline "não foi possível gerar" message instead of anything alarming.

## Backend API surface (`server/server.js`)

| Method & path | Purpose |
|---|---|
| `GET /api/cities` | List pinned cities |
| `POST /api/cities` | Add a pinned city `{id, nome, uf}` (IBGE municipio id) |
| `DELETE /api/cities/:id` | Remove a pinned city (purges its area's events once no city of that area is pinned) |
| `POST /api/research` | Group cities into areas, run the planned facets + curated, dedupe, find photos, curate, persist; return scored events + per-area/per-source (and per-facet) status. ~5–6 min (measured 5:45 for 2 areas, 181 events) |
| `GET /api/events` | Return cached `manualEvents + events`, each with a fresh `score`/`matchTags` (and `illustrationUrl` if generated) |
| `GET /api/my-events` | List saved events (any status) |
| `POST /api/my-events` | Upsert a saved event; sets status (default `interested`), optional dismiss `reason`; records feedback |
| `PATCH /api/my-events/:id/status` | Change status (`interested`/`going`/`visited`/`dismissed`, optional `reason`); records feedback, restoring undoes a dismissal |
| `POST /api/my-events/:id/rating` | `{liked: true\|false\|null}` — "Gostou?" after going; replaces the previous rating |
| `DELETE /api/my-events/:id` | Unsave/remove (un-saving an `interested` event undoes its save signal) |
| `POST /api/manual-events` | Quick-add an event found outside the app's sources; requires `title` + http(s) `url`; unknown `category` → `'other'` |
| `DELETE /api/manual-events/:id` | Remove a manually-added event |
| `GET /api/settings` | Get Gemini settings (`geminiApiKeySet`, `geminiApiKeySource`, masked preview — never the raw key — project id, preferences) |
| `POST /api/settings` | Save Gemini API key / project id / preferences; auto-tests if the key changed |
| `POST /api/settings/test` | Re-run the Gemini access test on demand |
| `DELETE /api/settings/gemini-api-key` | Remove the stored Gemini key |
| `GET /api/profile` | Learned profile: summary, tag weights (seed/bias), facet utilities, distance tolerance, memory |
| `POST /api/profile/tag` | `{tag, delta}` manual nudge (bias kept within ±3) |
| `PUT /api/profile/learned` | Edit the reflection summary `{likes, dislikes}` |
| `POST /api/profile/reflect` | Re-run reflection now; `503 GEMINI_NOT_CONFIGURED` without a key |
| `DELETE /api/profile/learning` | Forget feedback, summary and nudges (saved events stay) |
| `POST /api/events/:id/illustration` | Get or generate the AI illustration → `{url}`; 404 / 503 / `429 DAILY_CAP` |
| `GET /api/images/:file` | Serve a cached illustration |
| `GET /api/events/:id/ai-note` | Get (or lazily generate + cache) the AI note for one event; `503 AI_NOT_CONFIGURED` if no API key |

All of the above are also wrapped in `src/api/client.ts`'s `api` object — that's the
only place the frontend touches `fetch()` for these; add new backend routes there too
if the frontend needs them.

## Data storage

Everything lives in one file, `server/data.json` (path overridable with the `DATA_FILE`
env var — the tests use a temp file), loaded into memory at boot
(`loadData()`) and written back atomically (write to `.tmp`, then `fs.renameSync`)
after every mutation (`saveData()`). Top-level shape: `pinnedCities`, `events` (last
research run's results), `manualEvents`, `myEvents` (saved/status-tracked), `lastResearch`
(ISO timestamp), `aiNotes` (cache keyed by event id), `settings` (`geminiApiKey` —
fallback only, `geminiProjectId`, `preferences: {likes, dislikes}`), `feedback` (the
learning log, capped at 2000), `learning` (`manualTagBias`, `learned` summary) and
`illustrations` (event id → `{file, createdAt}`). Pinned cities also cache
`regiaoImediataId`/`regiaoImediataNome`. **`data.json` is
gitignored** (`server/.gitignore`) — it holds personal data. A fresh checkout with no
file starts from `DEFAULT_DATA` (Florianópolis pinned) and creates it on first write. No SQLite, no external DB — this
is deliberately the simplest thing that works, same pattern as the retired `tracker`
app's `data.json`. `loadData()` also runs small forward migrations (e.g. defaulting
pre-status `myEvents` records to `'interested'`, defaulting missing `settings`) so old
data files don't break after a schema change — extend that function, don't assume a
fresh shape. It keeps **only keys present in `DEFAULT_DATA`** (top level and
`settings`), so a retired key (e.g. the old `instagramHandles`) is dropped on the next
save — add new keys to `DEFAULT_DATA` or they'll be discarded.

## Frontend pages (tabs, not routes)

There's no router — `App.tsx` holds one `Tab` state (`'foryou' | 'events' | 'activities' | 'saved'`)
and conditionally renders. Think of these as pages for documentation purposes:

| Tab | Component(s) | Shows |
|---|---|---|
| Para você (default) | `ForYou` (`utils/forYou.ts` `buildForYouSections`) | Score ≥ 45 picks in the next 60 days, best first. Sections: "Até domingo", "Próximas semanas", "Vale a viagem" (>30 km or the regional facet). Ignores the category/date filters |
| Eventos | `EventList` filtered to `kind: 'event'` | Concerts, theater, exhibitions, conferences, sports — one-time scheduled happenings |
| Atividades | `EventList` filtered to `kind: 'activity'` | Tours/hikes, workshops/courses, gastronomy — bookable/experiential, not tied to one showtime |
| Salvos | `EventList` over `myEvents`, `variant="mine"` | Everything saved from either tab, with status controls (`interested`/`going`/`visited`/`dismissed`), "Gostou?" on visited events, and delete; `SavedStats` summary above it |

Eventos/Atividades sort by relevance ("Mais a sua cara", default) or date. The choice is
kept in `localStorage['event-scout:sort']`. Clicking a card's image or title opens
`EventDetailModal`. "Não tenho interesse" opens `DismissMenu`, which asks why. After every
feedback action, `App` re-fetches `/api/events` so the new scores apply immediately.

`CityManager` renders above the tab content (hidden on Salvos) regardless of active
tab. `AddManualEventModal` and `SettingsModal` are global modals toggled from the
header's "Adicionar evento" button and gear icon, respectively.

## Notable files

| File | Purpose |
|---|---|
| `src/App.tsx` | All top-level state (cities, events, myEvents, filters, tab); no router |
| `src/api/client.ts` | The only place the frontend calls `fetch()` — one function per backend route |
| `src/api/ibge.ts` | Direct browser calls to Brazil's public IBGE geography API (city picker) |
| `src/components/EventList.tsx` / `EventCard.tsx` | Grouped-by-category rendering. Each card shows the match badge, chips, `fitReason`, `vibe`, the image label and save/dismiss/status/rating actions |
| `src/components/ForYou.tsx`, `EventDetailModal.tsx`, `DismissMenu.tsx`, `LearningPanel.tsx` | "Para você" tab, the detail view, dismiss reasons, "O que aprendi sobre você" |
| `src/hooks/useEventImage.ts` | Real photo → lazy AI illustration (IntersectionObserver, 2 in flight) |
| `src/utils/tags.ts` | Tag labels/icons (mirrors `server/ranking/tags.js`), card chip order, dismiss reasons |
| `src/components/SettingsModal.tsx` | Gemini API key entry/test/removal + likes/dislikes preferences |
| `src/components/EventAiNote.tsx` | Lazy AI note fetch/display in the detail view (Anthropic-powered) |
| `src/utils/dateRange.ts` | `isWithinRange()` — today/7 days/month/quarter/all filter logic. `App.tsx` defaults to **30 days** (a 7-day default hid most facet results) and remembers the user's pick in `localStorage['event-scout:date-range']` |
| `src/utils/googleCalendar.ts` | Builds the "quick add" Google Calendar URL (no OAuth) |
| `server/server.js` | Express app, all routes, `data.json` load/save, cross-source dedupe, settings |
| `server/sources/index.js` | Source adapter registry (`gemini-search`, `curated`), `researchArea()` |
| `server/sources/areas.js` | IBGE região imediata lookup + grouping pinned cities into search areas |
| `server/sources/eventMatch.js` | "Same event?" rules (dedupe, Brazilian day) and "is this page about the event?" (image/link check) |
| `server/sources/linkCheck.js` | "Is this link dead?" (404/410, not-found titles, redirect to /404 or home) |
| `server/sources/facets.js` | `SEARCH_FACETS` (focus, queries, SC venues, prior, `always`/`once`) |
| `server/sources/geminiSearch.js` | Runs the planned facets and maps the output to `EventItem`s (dates, ids, tags, place) |
| `server/ai/geminiClient.js` | Gemini calls (grounded search, JSON, image), prompt construction, defensive JSON parsing, key test and error classification |
| `server/ai/curate.js` / `reflect.js` | Per-event fit/reason/vibe; the learned-taste summary |
| `server/ranking/` | `tags.js` (vocabulary + seed weights), `learning.js` (feedback → model, facet planning), `score.js`, `profile.js` (taste brief) |
| `server/images/` | `ogImage.js`, `wikimedia.js`, `index.js` (real-photo pipeline), `illustrate.js` (AI illustrations) |
| `server/sources/curatedEvents.js` | The one hand-maintained (non-scraped) source |
| `server/sources/dateParser.js` | PT-BR date-label parsing + recurring-weekday fallback |
| `server/ai/eventNote.js` / `tasteProfile.js` | AI note prompt + taste-profile-from-history logic (Claude) |
| `SOURCES.md` | Historical research diary for the retired per-site scrapers — read for background, not current architecture |

## Required environment / dependencies

- Optional: `GEMINI_IMAGE_MODEL` (default `gemini-2.5-flash-image`),
  `ILLUSTRATION_DAILY_CAP` (default 30) and `IMAGE_CACHE_DIR` (default
  `server/image-cache/` next to `data.json`).
- `server/.env` (copy from `server/.env.example`; gitignored): `ANTHROPIC_API_KEY`
  (per-event AI note — optional) and `GEMINI_API_KEY` (event search — takes priority
  over the in-app Settings key). Loaded from `server/.env` by absolute path, so it works
  whatever directory the server starts from; skipped when `NODE_ENV=test`. Neither key
  is required for the app to run — missing keys degrade gracefully per-feature.
- `server/package.json` dependencies are now just `express`, `cors`, `dotenv` — no
  `cheerio`, no `playwright`. Nothing in the backend renders or drives a browser
  anymore; all discovery goes through the Gemini HTTP API.

## Cross-app communication

See root `/Users/vpolianskyi/Projects/claude/CLAUDE.md` for the full protocol. This
app's involvement is narrower than the postMessage-only apps:

- **Implements** `orbit:theme` (`src/hooks/useTheme.ts`, source: `'orbit-events'`) —
  same pattern as every other app: broadcasts on local toggle, adopts an incoming
  `'light'`/`'dark'` theme from any other source, persists its own copy for standalone
  use. Origin-checked via `src/utils/orbitHub.ts`: messages are only accepted from, and
  only posted to, the hub origin (`http://localhost:5176` / `127.0.0.1:5176`, override
  with `VITE_HUB_ORIGIN`), never `'*'`.
- **Does not** send `orbit:route` or `orbit:navigate` — confirmed absent from `src/`
  (only `orbit:theme` postMessage traffic exists in this app). The root CLAUDE.md's
  cross-app survey already notes hub's `APP_SOURCES` lists `orbit-events` as a
  route-source placeholder that's never actually used — that's expected, not a bug to
  fix here.
- **Data access is different from the three backend-less apps**: hub does not reach
  into this app's data via `postMessage` at all. Since this app owns a real backend,
  hub just does a plain HTTP `fetch()` straight to it — see root CLAUDE.md
  § "Non-postMessage integrations": `hub/src/hooks/useEventsData.ts` calls
  `GET http://localhost:8745/api/events` and `GET http://localhost:8745/api/my-events`
  directly, cross-origin. `server/server.js` only allows the origins in
  `ALLOWED_ORIGINS` (default `http://localhost:5175,http://localhost:5176`) and returns
  403 for any other browser origin; requests with no `Origin` (curl, the Vite proxy)
  pass. The server binds to `127.0.0.1` by default. No relaying through the hub's
  `onMessage` listener is involved.

## Tests

```bash
npm test               # frontend: vitest (node by default, jsdom per file via docblock)
npm run typecheck      # tsc -b --noEmit (test files are typechecked too)
cd server && npm test  # backend: vitest + supertest
```

Both `test` scripts pin `TZ=America/Sao_Paulo`, so date tests run in the user's
timezone.

- **Frontend** (`src/**/*.test.{ts,tsx}`, config `vitest.config.ts`, setup
  `src/test/setup.ts` stubs `matchMedia`): pure utils (`dateRange`, `categories`,
  `stats`, `status`, `googleCalendar`), `api/client.ts` against a mocked `fetch` (URLs,
  methods, error messages), `utils/orbitHub.ts` + `hooks/useTheme.ts` (origin checks),
  `forYou` sections, and component tests for `App` (For You default, sorting, dismiss
  reason + score refresh), `EventList`, `EventCard` (badge/vibe/chips, image labels,
  dismiss menu, rating), `LearningPanel`, `SettingsModal` and `AddManualEventModal`, using the small `src/test/render.tsx` helper (react-dom + `act`, no Testing Library).
  Component tests need `// @vitest-environment jsdom` at the top.
- **Backend** (`server/test/*.test.js`, config `server/vitest.config.mjs`): supertest
  over every route in `server.js`. `test/loadApp.js` loads a fresh copy of `server.js`
  per test against a temp `DATA_FILE`, with Gemini (`callGeminiSearch`,
  `testGeminiAccess`, `callGeminiJson` for curation/reflection, `generateImage`) and Claude (`callClaude`) replaced by fakes — it patches the
  freshly required CommonJS module objects *before* requiring `server.js` (which
  destructures them at require time), so `vi.mock` isn't needed. `fetch` is stubbed so
  og:image enrichment never hits the network. Also unit tests for `dateParser.js`,
  `geminiSearch.js` (`mapItem`, `resolveStartDate`, `extractOgImage`),
  `geminiClient.js` (`parseEventsJson` incl. truncated/malformed output,
  `isGenericUrl`, `classifyGeminiError`), `curatedEvents.js`, `eventNote.js`
  (`parseResponse`) and `tasteProfile.js`. Also covered:
  - `learning.test.js`: signals, decay, dismiss reasons, distance, facet planning with an
    injected RNG
  - `score.test.js`
  - `curateAndImages.test.js`: curation batching, taste brief, reflection, areas, og/Commons
    fallback, illustration prompt
  - in `server.test.js`: feedback/profile/rating/illustration routes, area grouping in
    research, and re-ranking without a new search
- `server.js` exports `app` and only calls `listen()` under `require.main === module`.
