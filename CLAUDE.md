# Orbit — Personal Dashboard Suite

This directory holds a set of **independent** single-page apps that the user (a senior
developer at DataArt) runs together as one personal dashboard suite, tied together by
`hub`. There is **no shared backend and no shared database** — each app owns its own
storage, and the only integration mechanism between apps is `window.postMessage`
(orchestrated/relayed by `hub`) plus, for two apps, small per-app HTTP APIs that `hub`
polls directly.

Read this file first when a task touches more than one app, when you need to find
*which* app/store owns a piece of data, or when you're adding/debugging cross-app
communication. Each app also has (or should have) its own `CLAUDE.md` with
app-internal detail — this file is the map that tells you which one to open.

---

## Development lifecycle (every app, every change)

`main` is what runs on orbitos.live: a merge to `main` deploys. Nothing reaches `main` except
through a pull request the owner approved.

1. **Branch.** Start each feature or fix on its own branch from an up-to-date `main`
   (`feature/<short-name>`, `fix/<short-name>`). Never commit or push to `main` directly.
2. **Build it with tests.** Every bug fix has a regression test that failed before the fix
   (§ Testing). Run `./test-all.sh <app>` for what you touched; all green before the PR.
   A feature that changes what an app stores or computes also updates `mcp-server/` (its own
   CLAUDE.md § Coverage), so ChatGPT keeps seeing and changing everything.
3. **Commit only your own files**, by explicit path. Other sessions may have uncommitted work in
   this checkout: never sweep it in (`git add -A`, `git commit -a`), never stash or reset it.
4. **Open a pull request** to `main` (`gh pr create`) with what changed, why, and how it was
   tested. No AI attribution anywhere (global rule).
5. **Wait for validation.** CI (`.github/workflows/ci.yml`) runs test, typecheck, lint and build for
   every package on the PR. Watch it to the end (`gh pr checks <n> --watch`); fix failures on the
   branch until every check is green. A red or pending PR is not done.
6. **Send the owner the PR link** to review and approve. That is the last step of a feature:
   don't merge it yourself, don't enable auto-merge.
7. **Merge → deploy.** When the owner merges, CI runs on `main` and `deploy.yml` deploys to
   orbitos.live after it passes. After the merge, confirm the deploy finished (the Actions run, or
   the served build's date on the server) and that the change works there.

Data changes on the server (restores, moves) are not code and don't go through a PR, but each
one needs the owner's OK first and a check against the backups afterwards.

## Apps at a glance

| App dir | What it is | Port | Stack | Persistence | Own CLAUDE.md |
|---|---|---|---|---|---|
| `hub` | The dashboard shell — embeds the other apps as iframes, aggregates cross-app insight cards | 5176 | Vite + React + TS + Tailwind + React Router | none (pure aggregator) | `hub/CLAUDE.md` |
| `finance-tracker` ("Finança") | Household budget/finance tracker — PT-BR UI | 5174 | Vite + React 18 + TS + Tailwind v3 + Zustand + Recharts | Zustand `persist` in `localStorage`, synced to `sync-server` (shared by both people) | `finance-tracker/CLAUDE.md` |
| `investment-tracker` | Portfolio/transactions tracker across wallets & asset classes | 5177 | Vite + React + TS + Tailwind + Zustand | Zustand `persist` in `localStorage`, synced to `sync-server` (shared) | `investment-tracker/CLAUDE.md` |
| `fitness-tracker` | Food log, workouts, body metrics, supplements, goals — orange accent | 5178 (frontend) + 8747 (`fitness-tracker/server`, Apple Health sync webhook — polled only by this app itself, not by `hub`) | Vite + React + TS + Tailwind + Zustand (+ small Express sync server, see own CLAUDE.md) | Zustand `persist` in `localStorage`, synced to `sync-server` per person (photos as files there) | `fitness-tracker/CLAUDE.md` |
| `goals-tracker` ("Goals") | Visual roadmap (Goal → nestable Sub-goals → Task, as a bubble map or a list) + daily habit tracking + hobbies (what they take and give, what to take up next) — violet accent | 5179 | Vite + React + TS + Tailwind + Zustand | Zustand `persist` in `localStorage`, synced to `sync-server` per person | `goals-tracker/CLAUDE.md` |
| `saude` ("Saúde") | Household medicine cabinet (expiry, symptom finder, dose log) + medical records (exams, documents, follow-ups) — teal accent | 5180 (frontend) + 8748 (`saude/server`, its Express API — polled only by this app itself, not by `hub`) | Vite + React + TS + Tailwind + Zustand + Express server | Server-owned: `saude/server/data.json` + photo/document files on disk (all gitignored) | `saude/CLAUDE.md` |
| `sync-server` | Stores the household's data for the four apps above: one JSON document per app and scope | 8749 | Express | `sync-server/data/` (gitignored); `/opt/orbit/data/sync` in production | `sync-server/CLAUDE.md` |
| `mcp-server` | The ChatGPT connector: MCP endpoint + its own OAuth 2.1 server. Reads and changes all apps' data as the person who connected it | 8751 | Express + `@modelcontextprotocol/sdk` | OAuth clients and token hashes only (`mcp-server/data/`, gitignored; `/opt/orbit/data/mcp`). The data stays with sync-server, saude-api, events-api | `mcp-server/CLAUDE.md` |
| `ai-server` | The apps' AI helpers: the only code that calls OpenAI, with a monthly spending cap | 8752 | Express | Spending totals and saved reviews (`ai-server/data/`, gitignored; `/opt/orbit/data/ai`). Never health questions | `ai-server/CLAUDE.md` |
| `drive-backup` | Encrypted backups of all the data to the owner's Google Drive. Its page is the hub's `/settings` | 8753 | Express + `rclone` | Google connection, recovery key, settings, history (`drive-backup/data/`, gitignored; `/opt/orbit/data/drive-backup`) | `drive-backup/CLAUDE.md` |
| `event-scout` | Finds/saves local events | 5175 (frontend) + 8745 (`event-scout/server`, its Express API) | Vite + React + TS frontend; separate Express backend | Backend-owned (ask in `event-scout/CLAUDE.md`) | `event-scout/CLAUDE.md` |

`finance-tracker`, `investment-tracker`, `fitness-tracker`, `goals-tracker`, and `saude`
can *only* reach `hub` (and each other) via `postMessage` — none of them expose an HTTP API
that `hub` calls into. `event-scout` is the one exception to that for cross-app
purposes: it exposes a small HTTP API that `hub` polls directly (see
§"Non-postMessage integrations" below). `fitness-tracker` also runs a small companion
Express server (`fitness-tracker/server`, port 8747) — but it's a private, local-only
intake for that app's own Apple Health workout-sync feature (fed by an iOS Shortcuts
automation on the user's phone); only `fitness-tracker`'s own frontend polls it, `hub`
is not involved and doesn't know it exists. See `fitness-tracker/CLAUDE.md` § Apple
Health sync for the full data flow. `saude` is the same shape: its Express server
(`saude/server`, port 8748) owns the app's data and is called only by `saude`'s own
frontend; the hub sees Saúde purely through postMessage.

**Retired:** `tracker` (the old Express + vanilla-JS habit tracker) has been replaced
by `goals-tracker` and archived to `tracker.retired/` — not part of the running suite
anymore, kept only as a rollback reference (it predates this repo's git history).

(`finance-tracker/vite.config.ts` used to fall back to port `5173` when `PORT` was
unset; it now falls back to `5174`, matching every launcher.)

## Production (orbitos.live)

Deployed to one Hetzner VPS; see `docs/DEPLOYMENT.md` and `deploy/`. Caddy serves each
built frontend on its own subdomain (hub on the apex, then `finance.`, `investments.`,
`fitness.`, `goals.`, `saude.`, `events.`) and proxies `/api` to the Express servers in
Docker, exactly like the Vite dev proxies do. Every subdomain sits behind tinyauth
(`auth.`, one session cookie for `*.orbitos.live`, local users now, Google later), except
`fitness./api/workouts/webhook`, which the iPhone Shortcut calls with `X-Webhook-Secret`.
The login pages on `auth.` are Orbit's own (`login-page/`, a small Vite + TS page built to
`sites/auth`); tinyauth only answers their API calls behind them (see § Accounts and sync).
The hub reads event-scout's API same-origin at `orbitos.live/api`.
`.github/workflows/deploy.yml` builds the frontends with the production `VITE_*` URLs
after CI passes on `main`, rsyncs to `/opt/orbit/app` and restarts the stack. Data lives
in `/opt/orbit/data`, outside the synced code.

mcp.orbitos.live is the ChatGPT connector (`mcp-server/`): only `/authorize` and
`/oauth/consent` sit behind tinyauth; the rest (OAuth metadata, `/token`, `/mcp`) is public and
checked by mcp-server itself (Bearer tokens it issued). It reads and writes sync-server **as the
signed-in person**: sync-server's `TRUSTED_PROXIES` includes mcp-server's fixed address
`172.30.0.11`, so sync-server's own per-app rules still apply.

investments.orbitos.live also proxies `/nasdaq`, `/yahoo`, `/coingecko` and `/bingnews` (market data with no
CORS), mirroring `investment-tracker/vite.config.ts`. Any new dev proxy needs a Caddy route too, or it returns
`index.html` in production.

Things that exist only for this: `deploy/backup-server` runs finance-tracker's and
investment-tracker's backup middleware (normally Vite dev plugins) as a plain Node
server; fitness-tracker's server takes `LOOPBACK_ONLY=false`; finance's
`createBackupMiddleware(dir, trustedHosts)` takes the public hostname; fitness reads
`VITE_WORKOUT_SYNC_URL`. The four localStorage apps sync through `sync-server`
(§ Accounts and sync); localStorage is now only each browser's working copy.

## Accounts and sync (port 8749)

Two people use the suite: **Vadym Polianskyi** (`vadym`, the owner) and **Joyce
Example** (`joyce`). Login is tinyauth in production (password or Google); Caddy hands
the signed-in user to upstreams as `Remote-User` / `Remote-Email`.

| App | Model | Document |
|---|---|---|
| Finança | **Shared**: both see and edit everything. Every hand-added spending says who added it (`MonthlyEntry.addedBy`) | `finance/shared` |
| Investments | **Shared** | `investment/shared` |
| Fitness | **Per person**. The sidebar switch shows the other person's data, **view only** | `fitness/<person>` |
| Goals (roadmap + habits + hobbies) | **Per person**, fully separate (the server refuses the other's) | `goals/<person>` |
| Saúde, Event Scout | Unchanged: their own servers, common to both | — |

How it works:
- `sync-server/` keeps one JSON document per app and scope, with a `rev`. A document is the
  app's raw persisted Zustand values keyed by storage key (`{ "<key>": {state, version} }`),
  so each store's own `migrate` still runs. It keeps the last 30 revisions, refuses a stale
  `baseRev` (409, with the current document) and a save that drops more than half of a
  large list (409 shrunk, unless `force`).
- Identity: `ORBIT_PEOPLE` (`id|Full Name|login1,login2;...`, logins = tinyauth usernames
  and Google emails). Headers are trusted only from `TRUSTED_PROXIES` (Caddy). In dev,
  `DEV_USER=vadym` makes every loopback request Vadym, and an `X-Orbit-Dev-User` header
  (sent when a tab has `?as=joyce`) acts as Joyce.
- Each app has a copy of `src/sync/` (the suite shares no code): `syncClient.ts`,
  `merge.ts`, `people.ts`, `SyncStatusBadge.tsx`, `syncTestKit.ts` and their tests are
  **identical in all four apps**; edit one and copy it to the others. Each app adds its own
  `appSync.ts` (keys, scope kind, options) and `persistedStores.ts`.
- `main.tsx` boots in this order: `boot()` fetches `/me` and the document and writes it to
  localStorage, **then** App and the stores load (dynamic import), then `attach()`
  subscribes to the stores: a change is saved 1.5 s later, the server is polled every 10 s
  and on focus, a 409 is resolved by a three-way merge (`mergeDocs`: lists merged by item
  `id`, an edit beats a delete, objects key by key, otherwise mine wins) and retried.
  Offline: changes stay in localStorage (`orbit-sync:<app>` meta, `dirty`) and are merged in
  on reconnect.
- With sync on, an app's seed and one-off localStorage migrations are **skipped**: the
  server's data is already migrated, and a fresh browser would otherwise re-import history.
  A document missing on the server starts empty (Goals: with no habits, never the legacy
  habit seed). A browser never uploads its own copy (`allowAdopt: false` in every
  `appSync.ts`) and a never-synced browser always takes the server's copy, never merged.
  The one-time "adopt" that first moved the owner's data was dev-only, and on 2026-12-16
  it went wrong: a stale test browser uploaded first and the real browser was merged into
  it (sample entries, deleted transactions back). It was restored from the disk backups;
  the merge branch is gone (regression test in `src/sync/syncClient.test.ts`).
- Files are kept by sync-server too (`/__sync/files/<app>`), outside the document: Finança's big plans
  (shared), Fitness progress photos and Goals attached files (**their owner's only**, in Fitness's view of
  the other person too). Those two were in one browser's IndexedDB until 2026-12: Goals moves its old files
  by itself, Fitness when the person clicks (`src/sync/serverFiles.ts`, the same in both). A save that lacks a store's key keeps that store as it is on the server (a tab opened before
  the store existed doesn't know it).
- Not synced: price/FX caches, UI state.
- `VITE_SYNC=off` turns it off (the app then runs from localStorage alone, as before).
- The hub shows who is signed in (`/__sync/me`) and a **Sair** link:
  `auth./logout?redirect_uri=<hub>`.
- The login site's pages (`/`, `/login`, `/logout`, `/continue`, `/unauthorized`, `/error`) are
  `login-page/`, not tinyauth's: Caddy serves them and sends `/api/*` and every other path to
  tinyauth. The rule they keep: **a signed-in person never stays on the login site.** They go
  to `redirect_uri` if it is one of the suite's sites, otherwise to the hub. tinyauth's own
  pages sent a sign-in with no `redirect_uri` (after Sair, or a Google sign-in started from
  `auth.` itself) to a "you are logged in as …" card. Sair signs out at once, with no
  confirmation card. `npm run dev` in `login-page/` (port 5181) runs it against a stand-in
  tinyauth (user `vadym`, password `orbit`).
- Fitness: the Apple Health workout queue and the Saúde body profile are Vadym's only
  (`WORKOUT_SYNC_PERSON`; fitness-sync's `WORKOUT_SYNC_USERS` in production).

## AI helpers (`ai-server`, port 8752)

Finança (`/advisor`), Investments (`/advisor`), Fitness (`/coach`) and Saúde (`/perguntar`) call
`/__ai` on their own origin (Vite proxy in dev, Caddy in production); Event Scout's server calls
`ai-server` directly for its second search engine. Free rules computed in the browser come first and
work without a key; OpenAI is called only on a click, under a monthly budget (default US$3).
`src/ai/` and `src/i18n/dict/ai.ts` are copied between the apps like `src/sync/`. Design, costs and
what is sent: `ai-server/CLAUDE.md`.

## Google Drive backup (`drive-backup`, port 8753)

The hub's **Settings page** (`/settings`, `hub/src/components/settings/`) is the only page that calls
it, at `/__drive` on the hub's own origin (Vite proxy in dev, the `(drive)` snippet in Caddy). Only
the owner gets in (the first of `ORBIT_PEOPLE`, or `BACKUP_OWNER`): anyone else's settings page shows
no backup section. It mounts the whole data folder **read-only** and never packs its own folder (the
recovery key) or Caddy's certificates. A new service that keeps data in `/opt/orbit/data/<name>` is
in the backups by itself; give its folder a name in `hub/src/i18n/dict/backup.ts` (`part.<name>`).
`npm run dev:fake` in `drive-backup/` tries it all with a pretend Google.

## Language (English / Português)

Every app speaks English and Brazilian Portuguese. The language belongs to the **person**:
sync-server keeps it (`GET /__sync/me` → `lang`; `PUT /__sync/prefs {lang}`), defaulting to
the 4th field of their `ORBIT_PEOPLE` entry (Vadym `en`, Joyce `pt`), else `en`. Anyone can switch
at any time with the **EN | PT** switch (hub header next to the account, and each app's sidebar
next to the theme toggle); the choice is saved for them and follows them to every device.

- Each app has `src/i18n/`: `lang.ts`, `LangSwitch.tsx`, `hardcodedText.ts`, `i18n.test.ts` and
  `lang.test.ts` are **identical in all seven apps** (edit one, copy to the others), like
  `src/sync/`. `dict/sync.ts` is identical in the four sync apps. Per app: `index.ts` (merges
  `dict/*.ts` into `t()`), the `dict/<area>.ts` files (English and Portuguese side by side via
  `defineDict(en, pt)`; TypeScript refuses a missing Portuguese key) and `allowlist.ts`.
- `t('area.key', {vars})` is read at call time; each app's root re-mounts its tree keyed by the
  language (`LangRoot` in `main.tsx`). The hub instead re-renders (it must never reload its
  iframes) and broadcasts `{source:'orbit-hub', type:'orbit:lang', lang}` to every iframe, also
  on each frame's load; an app's own switch posts the same message up, and the hub passes it on.
  `initLang()` in each `main.tsx` asks `/__sync/me` (Caddy and every Vite dev server proxy
  `/__sync`, Saúde and Event Scout included) and listens to the hub (origin-checked).
- Dates, month and weekday names follow `locale()` (`en-US` / `pt-BR`). **Money and number
  formatting do not change with the language.**
- User data (category, medicine, goal names, notes), seed data, migrations, stored enum values
  and Gemini output are never translated; stored values are translated only when displayed.
- `i18n.test.ts` fails on any UI text typed straight into the code (JSX text, `placeholder`/
  `title`/`aria-label`, `label:` properties, `confirm()`/toasts, sentence-like literals). Silence a
  real non-text with `// i18n-ignore`, a data file with `// i18n-ignore-file`, or list same-in-both
  text in `allowlist.ts`.
- `login-page/` (no person yet) has its own small `src/i18n.ts`: the browser's language, or the
  EN | PT switch under the card, remembered on `auth.`.

## Running everything

```bash
./run-all.sh
```

Kills whatever is *listening* on the fourteen service ports (seven frontends + the seven
Express servers, `sync-server` first; `lsof -sTCP:LISTEN`, so a browser tab connected to the hub is never
killed), starts all of them in the background, and waits until each responds. Every
`vite.config.ts` uses `strictPort: true`, so a busy port fails loudly instead of
silently moving an app onto another app's port. Open `http://localhost:5176` afterward — that's the hub,
with the other apps embedded. Per-app dev servers can also be started individually
(see each app's own CLAUDE.md), or via `.claude/launch.json` configs by name if you're
driving them through Claude Code's browser-preview tooling.

Logs land in `.run-logs/<name>.log`; PIDs in `.run-pids`.

## Testing

```bash
./test-all.sh              # every package: test, typecheck, lint, build → pass/fail matrix
./test-all.sh hub goals    # only packages whose name contains a filter
```

Starts no servers and binds no ports. Per-step logs go to `.test-logs/<package>.<step>.log`.
Every package (the seven frontends plus `fitness-tracker/server`, `event-scout/server`,
`saude/server` and `sync-server`) has `npm test` (vitest). Conventions shared across the suite:

- Tests run with `TZ=America/Sao_Paulo`, the user's timezone, so date-edge tests
  (month/year rollover, "today" after 21:00) mean something.
- The default environment is `node`. Files that need `window` or `localStorage` opt in
  with a `// @vitest-environment jsdom` docblock. No `@testing-library` is used;
  hooks and components are rendered with tiny local helpers where needed.
- Store tests drive Zustand stores through `getState()` / `setState()` and reset them,
  plus `localStorage.clear()`, in `beforeEach`.
- The Express servers export `app` (they only `listen` when run directly) and honour a
  `DATA_FILE` env var, so supertest runs against a temp file.
- Every bug fix comes with a regression test that failed before the fix. See
  `QA_REPORT.md` for the audit these came from.

---

## Cross-app communication protocol

All embedded apps (`finance-tracker`, `investment-tracker`, `fitness-tracker`,
`goals-tracker`, `saude`) mount a
`ParentBridge` (pushes app summary data outward) and, where they have real client-side
routes, a `RouteBridge` (pushes the current path outward) — both no-ops when
`window.parent === window` (i.e. running standalone, not embedded). Every message has
a `source` field identifying the sending app and a `type` field identifying the
message kind. `hub/src/App.tsx`'s `Shell()` component holds the single top-level
`onMessage` listener. The actual relay decisions live in a pure, unit-tested
`hub/src/utils/relay.ts` → `routeMessage(data, origin, cache)`, which returns a list of
actions (forward / navigate / cache / attention) that `Shell()` carries out.

### Origin trust (applies to every message below)

Nothing is posted with target `'*'` anymore, and every listener checks `e.origin`:

- **Apps → hub:** each embedded app has its own `orbitHub.ts` (in `src/utils/` or
  `src/bridge/`; the suite shares no code, so it's copied the way `useTheme.ts` is).
  `postToHub(msg)` posts only to the hub origin (`http://localhost:5176` /
  `http://127.0.0.1:5176`, or `VITE_HUB_ORIGIN`). It's a no-op when the app is
  standalone or framed by anything else. `isFromHub(e)` is the receive-side check.
- **Hub → apps:** `hub/src/utils/origin.ts`. `isTrustedOrigin()` accepts only the exact
  origins of the embedded apps, derived from `APP_URLS` in `hub/src/config.ts`.
  `targetOriginFor(url)` is the target used for every iframe post.
- **Theme:** receivers also drop any `theme` value that isn't `'light'` or `'dark'`.

If you add an app or change a port, update `hub/src/config.ts`. The hub-side allowlist
follows from it automatically.

### 1. Theme sync — `type: 'orbit:theme'`

Every app implements the same pattern:
broadcast `{ source: '<own-source>', type: 'orbit:theme', theme }` on local toggle
*and* listen for the same message from anyone else, adopting it if the source isn't
itself (guards against echo loops). Hub is the source of truth while apps are
embedded — toggling theme in the hub broadcasts to every iframe; each app also
persists its own copy so it remembers the last theme when opened standalone.

| App | Source string |
|---|---|
| hub | `orbit-hub` |
| finance-tracker | `orbit-finance` |
| investment-tracker | `orbit-investment` |
| fitness-tracker | `orbit-fitness` |
| goals-tracker | `orbit-goals` |
| event-scout | `orbit-events` |
| saude | `orbit-saude` |

Implementation lives in each app's `src/hooks/useTheme.ts`.

### 2. Route memory — `type: 'orbit:route'`

Sent by an app whenever its own client-side route changes:
`{ source: '<own-source>', type: 'orbit:route', path }`. Hub-only receiver:
`hub/src/utils/routes.ts` → `listenForRouteChanges()`, which maps the source back to
an `AppId` and persists it to `localStorage['orbit:lastpath:<app>']`. Used so
reopening an iframe after a hub refresh restores the sub-path instead of bouncing to
the app's root.

Senders: `finance-tracker/src/components/shared/RouteBridge.tsx`,
`investment-tracker/src/components/shared/RouteBridge.tsx`,
`fitness-tracker/src/bridge/RouteBridge.tsx`,
`goals-tracker/src/bridge/RouteBridge.tsx`,
`saude/src/bridge/RouteBridge.tsx`.

**Known gap:** `hub/src/utils/routes.ts`'s `APP_SOURCES` also lists `orbit-events` as a
valid route source, but `event-scout` doesn't actually send `orbit:route` anywhere —
likely because it's loaded directly by hub nav rather than kept always-mounted like
finance/investment/fitness/goals. Harmless dead code, not a bug, but don't assume that
app persists sub-paths.

### 3. "Back to Orbit" navigation — `type: 'orbit:navigate'`

Sent by an embedded app's own sidebar button to jump the hub itself to a path:
`{ source: '<own-source>', type: 'orbit:navigate', path: '/' }`.

- Senders: `investment-tracker/src/components/layout/Sidebar.tsx` (`goToOrbit()`),
  `fitness-tracker/src/components/layout/Sidebar.tsx` (`goToOrbit()`),
  `goals-tracker/src/components/layout/Sidebar.tsx` (`goToOrbit()`),
  `saude/src/components/layout/Sidebar.tsx`.
- Receiver: `hub/src/utils/relay.ts` `routeMessage()` (executed by `Shell()` in
  `hub/src/App.tsx`) — `NAVIGATE_SOURCES` = `['orbit-investment', 'orbit-fitness',
  'orbit-goals', 'orbit-saude']`.
  Finance-tracker and event-scout have no such button at all.

(Previously the hub only checked `orbit-investment` here, so fitness-tracker's "back to
Orbit" button was a silent no-op when embedded — fixed when goals-tracker's own
navigate support was added, by widening the check to a source list instead of a single
string. Saúde was added to that list too.)

### 4. Finance ↔ Investment salary/income sync — three related message types

The most involved cross-app feature in the suite. All three types are sent with
`source: 'finance-tracker'` (note: **not** `orbit-finance` — see gotcha below) and
relayed verbatim by the hub to investment-tracker's iframe.

- **`type: 'income-history'`** — finance-tracker's `ParentBridge.tsx` broadcasts its
  *entire* salary history (`{year, month, salary (BRL centavos), isActual}[]`) to
  `window.parent` whenever `monthConfigs` changes. Hub caches the last copy
  (`cachedIncomeHistory` ref in `Shell()`) and relays it to investment-tracker.
  Received by `investment-tracker/src/components/income/IncomeSyncModal.tsx`, which
  lets the user manually convert months into USD-converted transactions.
- **`type: 'request-income-data'`**, `source: 'orbit-investment'` — sent by
  `IncomeSyncModal` on mount (embedded only) to ask for a fresh copy. Hub replies from
  its cache if it has one; otherwise forwards the request to finance-tracker as
  `{ source: 'orbit-hub', type: 'request-income-data' }`. finance-tracker's
  `ParentBridge.tsx` listens for this (guarded by the same `window.parent === window`
  no-op check as its other listeners) and replies with a fresh `income-history`
  broadcast built from its current `monthConfigs`, so the hub's forward-to-finance
  fallback now has a real receiver on the other end.
- **`type: 'salary-receipt'`**, `source: 'finance-tracker'` — sent by
  `finance-tracker/src/components/dashboard/SalaryModal.tsx` when the user logs a
  partial/full salary receipt with "sync to Investment" checked:
  `{id, date, amountUSD, rate}`. Relayed by the hub to investment-tracker's
  `src/components/income/SalaryReceiptListener.tsx`, which records it as **income** —
  an `IncomeRecord` for the receipt's month in the Income log, the figure behind the
  investment-rate chart. **Not** a wallet deposit: salary has no wallet, and the old
  design (book a `Deposit` into a Cash wallet chosen in a one-time
  `SalarySyncSetupModal`) asked a question with no answer and could not be dismissed
  — Cancel only hid the modal until the next load. Dedupe is a `salary-receipt:<id>`
  marker in the record's note. A receipt for a month that already has income logged
  another way (the Income page's "Sync income", or a hand-typed entry) is **not**
  added, so a manually synced salary is never counted twice; a dismissible notice
  says so and offers "Add anyway".

Hardening (see `QA_REPORT.md`): finance-tracker refuses to save or send a "synced"
receipt when `amountUSD <= 0`. investment-tracker's persisted receipt queue
(`syncSettingsStore.pendingSalaryReceipts`) belongs to the old wallet flow: on mount
the listener resolves anything left in it through the same income rule and empties it
for good, then posts `orbit:attention` with `pending: 0` to clear the hub badge. The
store keeps its saved shape only so older backups still import.

**Known inconsistency:** finance-tracker uses two different `source` strings for its
own outgoing messages — `'finance-tracker'` for `income-history` / `summary` /
`salary-receipt` / `request-savings-data` (in `ParentBridge.tsx` / `SalaryModal.tsx` /
`InvestmentSavingsListener.tsx`), but `'orbit-finance'`
for `orbit:route` and `orbit:theme` (`RouteBridge.tsx` / `useTheme.ts`). Both
investment-tracker and fitness-tracker use one consistent source string for
everything. Not a bug today (the hub checks the specific string each message actually
uses), but a trap if you add a new finance-tracker message and guess the wrong one.

### 5. Dashboard summary push — `type: 'summary'`

finance-tracker, investment-tracker, fitness-tracker, goals-tracker, and saude each push a
live summary object for the hub's own Dashboard cards, on every relevant state change:

| App | Source used | Payload | Sender | Hub hook |
|---|---|---|---|---|
| finance-tracker | `finance-tracker` | `{year, month, salary, received, planned, paid, resto, savingsTotal, savingsReal, caixinhaNet, overdueCount, overdueTotal, dueCount, byCategory[] (each with `outflow`, `spentPlanned`, `spentUnplanned`), quickSpent, daysRemaining, dailyBudget, history[] (six months of `{year, month, income (received), expectedIncome, spent, saved, inProgress}`)}` — the hub's two money charts use only the real figures (received/spent/saved) | `ParentBridge.tsx` | `hub/src/hooks/useFinanceBridge.ts` |
| investment-tracker | `orbit-investment` | `{totalValue, topAssetClass, valuation, transactionCount, allocation[], history[]}` (allocation and the 12-month `history` come from the daily snapshots, `hubPortfolio()`) | `ParentBridge.tsx` | `hub/src/hooks/useInvestmentBridge.ts` |
| fitness-tracker | `orbit-fitness` | shape from `useFitnessSummary()` (today's calories/goal, protein, latest weight, workouts this week, calories for the last 7 days) | `FitnessBridge.tsx` | `hub/src/hooks/useFitnessBridge.ts` |
| goals-tracker | `orbit-goals` | `GoalsSummary` — roadmap totals/top-goal progress + habit totals/streaks (see `goals-tracker/CLAUDE.md`) | `GoalsBridge.tsx` | `hub/src/hooks/useGoalsBridge.ts` |
| saude | `orbit-saude` | `SaudeSummary` — `{loaded, total, expiredCount, expiringCount, nextExpiring: {name, expiresOn}\|null, needsReviewCount, pendingCount, documentCount, nextFollowUp: {title, personName, date}\|null, nothingForFever?, packageCount, expiringList[] (up to 6 `{name, expiresOn, state}`, expired first)}` (`expiresOn` is `YYYY-MM` or `YYYY-MM-DD`) | `saude/src/bridge/SaudeBridge.tsx` | `hub/src/hooks/useSaudeBridge.ts` |

This is why `hub/src/App.tsx` keeps finance, investment, fitness, goals, and saude iframes all
**permanently mounted** (CSS-hidden off-screen when not the active tab, `FRAME_HIDDEN`
vs `FRAME_VISIBLE`) — the push has to keep flowing even while you're looking at a
different tab. An app that was never opened runs **parked**: only its bridges, no pages or
charts (§ Fast opening). (Only habits/events used to be genuinely on-demand-mounted, back when
habits was the old HTTP-polled `tracker` app — confirmed directly against the current
`Shell()` JSX, since this doc previously claimed fitness was on-demand too, which the
code doesn't actually do.)

finance-tracker's `resto` is computed with the same `monthResto` selector the Dashboard
uses (`src/selectors/hubSummarySelectors.ts`), so the hub card and the app agree.

### 6. Investment → Finance savings contributions — `savings-contributions` / `request-savings-data`

The reverse direction of §4. It lets finance-tracker show its savings plan against
what actually got invested.

- **`type: 'savings-contributions'`**, `source: 'orbit-investment'`, sent by
  `investment-tracker/src/components/shared/SavingsBridge.tsx`. The hub caches the last
  copy and relays it to finance-tracker's
  `src/components/shared/InvestmentSavingsListener.tsx`.
- **`type: 'request-savings-data'`**, `source: 'finance-tracker'`, sent by
  `InvestmentSavingsListener` on mount. The hub replies from its cache, or otherwise
  forwards `{source: 'orbit-hub', type: 'request-savings-data'}` to investment.
  `SavingsBridge` answers only when the source is `orbit-hub` or `finance-tracker`.
- The payload also carries `fx: {brlPerUsd, asOf}`, Investment's live USD rate. Finança keeps it
  (`investmentSavingsStore.usdRate`) and, for each month whose salary is
  set in dollars (`MonthConfig.plannedSalaryUSD`, in the Salary modal; that month only),
  `UsdSalarySync` keeps its expected salary at dollars × rate (`utils/usdSalary.ts`); past months keep theirs.
  A caixinha inside an investment wallet (e.g. NuBank → Carro) is reported as a destination
  of its own, under the id it had back when it was a wallet, so a goal linked to it keeps
  working — see `investment-tracker/CLAUDE.md` § Caixinhas.

### 7. Hub → app "open this page" — `type: 'orbit:open'`

`{ source: 'orbit-hub', type: 'orbit:open', path }`, sent by the hub's home-page quick actions
(`hub/src/utils/quickActions.ts`) into finance, investment, fitness, goals or saude's iframe.
Each app's `RouteBridge` navigates to `path`, checked by `hubOpenPath()` in its `orbitHub.ts` (hub
origin only, plain in-app paths only). A page that has an add form opens it on `?add=1`
(`src/hooks/useOpenFromQuery.ts` in finance, investment and fitness): finance `/spending`, investment
`/log`, fitness `/food` and `/body`. If the iframe was still booting, the hub resends when the app
reports its first `orbit:route` (`hub/src/utils/pendingOpen.ts`).

### 8. Attention badge — `type: 'orbit:attention'`

`{ source: '<own-source>', type: 'orbit:attention', pending: number }`. An app asks the
hub to show a count pill on its nav item because it needs the user while its iframe is
hidden. The hub stores the count per app in `Shell()` state. It's cleared only when the
app posts `0`; visiting the tab doesn't clear it. Saúde is the one real sender today:
`pending` = expired medicines + medicines awaiting classification review.
investment-tracker no longer has anything to badge (salary receipts need no setup — §4)
and only ever posts `0`, to clear a badge left by an older build; the receiver still
works for any app.

### 9. Fitness → Saúde body profile — `body-profile` / `request-body-profile`

Saúde personalises doses by weight/age, so it needs fitness-tracker's body data. Same
cache-and-replay shape as §4's `income-history` / `request-income-data`.

- **`type: 'body-profile'`**, `source: 'orbit-fitness'`,
  `payload: { weightKg?, weightDate?, heightCm?, birthYear?, gender?: 'male'|'female', bodyFatPct? }`
  — sent by `fitness-tracker/src/bridge/BodyProfileBridge.tsx` (mounted next to
  `FitnessBridge`) on mount and whenever one of those values changes. Weight comes from
  the most recent `BodyEntry` with a weight, body fat from the most recent one with body
  fat, the rest from the Profile; unset values are left out
  (`fitness-tracker/src/bridge/bodyProfile.ts`). The hub caches the last copy
  (`RelayCache.bodyProfile`) and relays it to saude's iframe.
- **`type: 'request-body-profile'`**, `source: 'orbit-saude'` — sent by saude on mount.
  The hub replies from its cache, or otherwise forwards
  `{source: 'orbit-hub', type: 'request-body-profile'}` to fitness, whose
  `BodyProfileBridge` answers (only when `isFromHub(e)` and the source is `orbit-hub`)
  with a fresh `body-profile`.
- Saúde stores the synced values on its server (only the household's first person;
  anyone else is entered manually) — see `saude/CLAUDE.md`.

### 10. Hobbies ↔ Finance — `hobby-bill` / `finance-bills`

A hobby's cost (goals-tracker) can be paid by a recurring payment in Finança. **Finança owns the payment**
(a `SpendingTemplate` like any other). A cost either follows one that was already there (`bill.own: false`, only
read) or makes its own (`own: true`, template id `hobby-<costId>`), which goals-tracker then keeps in step.

- **`type: 'finance-bills'`**, `source: 'finance-tracker'`, `payload: { categories, bills[] }` (each `{id, name,
  categoryId, amount, payDay?, once, amounts: {'YYYY-MM': BRL} for 13 months, paidThisMonth}`, no card faturas), from
  `finance-tracker/src/components/shared/HobbyBillsBridge.tsx` on mount and on change. The hub caches it
  (`RelayCache.financeBills`) and relays it to goals. A price, pay day or category changed in Finança comes back to
  the cost this way.
- **`type: 'request-finance-bills'`**, `source: 'orbit-goals'`: answered from the cache, or forwarded to finance.
- **`type: 'hobby-bill'`**, `source: 'orbit-goals'`, `payload: {op: 'save', stamp, order} | {op: 'remove', stamp, id}`.
  Finança validates it, applies it (`finance-tracker/src/store/hobbyBills.ts`) and answers **`hobby-bill-done`**
  `{id, stamp, error?}` (`category`, `days`, `period`, `invalid`).
- **Nothing is lost while Finança is closed.** The cost keeps `bill.pending` = the stamp (synced with the hobby) until
  the answer with that same stamp; `bridge/FinanceBridge.tsx` sends what is pending whenever Finança speaks. ChatGPT's
  changes travel the same way: mcp-server only sets `pending`, or adds to `billRemovals`. Orders can be repeated safely.
- **Past and paid months are never changed**: a new price keeps their amounts, a new period keeps their entries, and
  removing deletes only unpaid bills from the current month on.

### Non-postMessage integrations (events; and why saude isn't one)

`event-scout` runs its own small Express backend, so the hub just `fetch()`s it
directly over HTTP instead of using postMessage:

- `hub/src/hooks/useEventsData.ts` → `GET http://localhost:8745/api/events` and
  `GET http://localhost:8745/api/my-events` (`event-scout/server`). The derivation is in
  `hub/src/utils/eventsSummary.ts`. event-scout stores a dismissed event as a saved event
  with `status: 'dismissed'`, so only `interested` / `going` count as saved. Manual
  events (`source: 'manual'`) aren't counted in `totalFound`.
  Since the 2026-11 discovery rework, each event also carries a relevance `score` (0–100),
  `tags`, `vibe` and similar fields (see `event-scout/CLAUDE.md` § Ranking). The hub ignores
  them today; a "top pick" card could use `score`.

`saude/server` (port 8748) is **not** one of these: like fitness's sync server it is
polled only by its own app's frontend, never by the hub. It also resolves the Gemini key
Saúde uses for classification — its own `saude/server/.env` first, then
`event-scout/server/.env` (see `saude/CLAUDE.md`).

So "everything talks over postMessage" isn't quite accurate — it's specifically the
four backend-less, localStorage-only apps (plus saude, whose server is private to it)
that need it; the one app whose server the hub reads just gets polled. (Habits used to be in this section too, back when it lived in
the old `tracker` Express app polled at `GET :8743/api/data` — `goals-tracker` replaced
it with a postMessage-pushed `GoalsSummary`, same as finance/investment/fitness.)

---

## Where to look for common tasks

| You want to... | Look at |
|---|---|
| Change a budget/salary/spending feature | `finance-tracker/` — see its own CLAUDE.md for pages/stores |
| Change a portfolio/wallet/transaction feature | `investment-tracker/` |
| Change food/workout/body/supplement tracking | `fitness-tracker/` |
| Change the hub's home page (charts, quick actions) or nav | `hub/src/components/Home.tsx` + `hub/src/components/home/`, `hub/src/App.tsx` |
| Add/debug a message between two apps | This file (§ Cross-app communication), then the specific `ParentBridge.tsx` / `RouteBridge.tsx` / relevant listener component named above |
| Change theme sync behavior | Every app's `src/hooks/useTheme.ts` — near-identical: one module-level theme shared by all `useTheme()` callers (`useSyncExternalStore`), so charts re-theme when the sidebar toggles. Copy the pattern if adding a new app |
| Back up / restore an app's data | Each app's Settings (finance: Insights page) — every app has a versioned full JSON export + validated import; see its own CLAUDE.md § Backup. The whole suite: the Google Drive backup (hub → Settings), restored as in `docs/DEPLOYMENT.md` § Backups and restore |
| Change the Google Drive backup or the hub's Settings page | `drive-backup/` and `hub/src/components/settings/` |
| Change the roadmap (goals/sub-goals/tasks) | `goals-tracker/` — see its own CLAUDE.md |
| Change hobbies | `goals-tracker/src/pages/Hobbies.tsx` + `src/store/hobbyStore.ts` + `src/utils/hobbies.ts` |
| Change habit tracking | `goals-tracker/src/pages/Habits.tsx` + `src/store/habitStore.ts` |
| Change big plans (roadmap, stages, costs, photos) | `finance-tracker/` § Big plans; files in `sync-server/fileStore.js`; MCP in `mcp-server/financeProjects.js` + `toolsProjects.js` |
| Change the medicine cabinet, expiry, doses or medical records | `saude/` (frontend) and `saude/server/` (backend) — see its own CLAUDE.md |
| Change what ChatGPT can read or do (MCP tools, OAuth) | `mcp-server/` — see its own CLAUDE.md |
| Change an AI helper: prompt, model, budget | `ai-server/`; the figures it gets are each app's `*Facts()` function |
| Change event discovery/saving | `event-scout/` (frontend) and `event-scout/server/` (backend) |

## Fast opening (parked apps, lazy pages)

The hub opens five apps to show its home page, on a phone too, so an app nobody is looking at must
cost little.

- **`src/shell/` is identical in Finança, Investments, Fitness, Goals and Saúde** (edit one, copy
  to the others), and so is `i18n/dict/shell.ts`. `parked.ts`: the hub keeps an app that hasn't
  been opened in a **1x1 px iframe**, and that size is the whole signal: `useParked()` is true, and
  `App.tsx` mounts only the bridges and listeners. The first time the frame gets a real size the
  app wakes up and stays awake. `appSync.ts` polls every 60 s while parked (10 s awake) and not at
  all in a hidden browser tab; `main.tsx` polls at once on waking.
- **Pages load on demand** (`lazyPage` in each `App.tsx`; the rest are fetched in idle time by
  `warmPages`), **charts when they come near the screen** (`lazyChart(load, name, height)`: the
  height reserves their space), **modals on first use** (`lazyModal`). recharts must never be
  imported statically by a page. A page chunk missing after a deploy reloads the app once.
- **`bootPreload.ts`** (identical in the five; Saúde uses only its `vendorChunks`) preloads the
  chunks `main.tsx` imports after `boot()`, and **fails the build if a store ends up in the
  entry's static imports**: stores must load after the sync boot (§ Accounts and sync).
- **Hub**: `useFrameQueue` starts the app you opened first and the rest one at a time.
  `useSummaryBridge` keeps each app's last summary in localStorage
  (`utils/summaryCache.ts`, dropped when another person signs in), so the home page shows numbers
  at once and refreshes them as the apps answer.

## Tablets and phones

- **Hub top bar.** All seven destinations always fit: a seven-column grid with 44px buttons, icons
  alone on phones, icon over label from `sm`, inline from `xl`. Below `xl` the language, theme,
  refresh and sign-out are in the avatar's menu (`AccountMenu.tsx`). Nothing may be added beside
  the grid on a phone. The hub can be installed to the home screen (`public/manifest.webmanifest`).
- **Touch targets.** Each `index.css` gives icon buttons and text buttons at least 32px under
  `@media (pointer: coarse)`, in the base layer. A button with its own `h-*` class keeps its size.
- **Menu bar on top.** The menu bar is `z-[35]`: above any page's sticky header (`z-20`), below
  drawers and modals (`layout/stacking.test.ts`). A scroll box with sticky cells gets `isolate`.

- **Keyboard.** On iPad/iPhone the on-screen keyboard covers a fixed iframe. While it is open the hub
  fits the visible app frame to the visual viewport (`hub/src/utils/keyboardFrame.ts` +
  `hooks/useKeyboardFrame.ts`), and every embedded app scrolls the focused field back into view
  (`src/utils/keepFocusVisible.ts`, **identical in all six apps**, started in `main.tsx`). Android
  Chrome gets the same from `interactive-widget=resizes-content` in each `index.html`. Each
  `index.css` sets inputs to 16px on touch screens, below which iOS zooms the page in.
- **Sidebar.** Finança, Investments and Fitness: `components/layout/sidebarLayout.ts` (identical in
  the three). Docked with a mouse from 1024px; otherwise a drawer behind a menu bar. The person can
  hide/pin it, remembered per browser (`<app>:sidebar`). Goals and Saúde keep their own phone nav and
  use the icon rail on touch screens at any width (Tailwind screen `nav`).
- **Bottom tabs on phones.** Below 768px Finança, Investments and Fitness show a bottom tab bar like
  Saúde's (`components/layout/MobileTabs.tsx`): four main pages from `TABS` in `nav.ts`, and a last
  "Mais"/"More" button that opens the drawer (it takes the current page's label when that page isn't a
  tab). The top menu bar keeps only the page title there. `Layout` pads `<main>` (`pb-24`) so content
  clears the bar, and sets `--bar` (the menu bar's height, 0 when docked) so a sticky page header sits
  under it (`md:top-[var(--bar,0px)]`). Finança's `FloatingActions` sit above the bar (`bottom-20`).
- **Phone layout rules** (checked at 390px in every app):
  - Never a bare `grid-cols-3/4`: start at 1 or 2 columns and widen from `sm:`/`md:`.
  - Header rows with buttons get `flex-wrap`. Tab strips and chip rows scroll sideways
    (`overflow-x-auto`, children `shrink-0 whitespace-nowrap`). Wide tables scroll inside their card
    (`overflow-x-auto`, never `overflow-hidden`), or hide secondary columns (`hidden sm:table-cell`)
    and show them as a second line in the cell (Investments' `TransactionLog.tsx`).
  - Donuts with labels beside the ring switch to a list under it on a narrow card
    (`DistributionPieChart`/`NestedDonut` below 400px, `AllocationPieChart` below 640px).
  - What a phone is opened for comes first. Finança's Dashboard puts A pagar and Poupança before its
    charts, which fold behind "Mostrar gráficos do mês"; Fitness
    Today puts Health Metrics last and Food Log hides its 30-day chart (Progress has it).
- **Hover-only actions.** Row actions revealed by `opacity-0 group-hover:opacity-100` (edit, delete)
  are shown on touch screens by a `@media (hover: none)` rule in each `index.css`. Hover tooltips are
  left out by `pointer-events-none`, which a tooltip must carry; per-cell hints (`group-hover/cell`)
  and the FAB labels (`group-hover/fab`) are left out on purpose.

## Security rules (keep these true)

- **`localRequest.js` is identical in all seven Node servers** (sync, ai, mcp, drive-backup, saude, event-scout, fitness;
  `sync-server/test/localRequest.test.js` checks the copies). Servers with a `DEV_USER` use
  `isLocalRequest(req)`; the others `app.use(refuseRebinding)`. Without it any website open in the
  browser could reach the dev servers through DNS rebinding.
- **The browser may only run and call what the Caddyfile's CSP allows.** A new browser-side `fetch` to
  another host needs that host in the site's `(spa)` connect-src; a change to an inline `<script>` in an
  `index.html` needs its new hash. `deploy/backup-server/csp.test.ts` fails on both.
- **Identity headers come from tinyauth only.** `(auth)` deletes the browser's `Remote-*` before asking
  tinyauth; a new route that skips `(auth)` must `import no_identity`. `deploy/caddy-test/run.mjs` checks it
  against the real Caddy image (CI job "proxy and containers"; needs Docker).
- **A URL that came from a person, a model or a web page** is fetched only through a public-address check
  (`event-scout/server/images/publicFetch.js`, `mcp-server/fetchFile.js`) and opened only if it is http(s).
  A path or file name from an imported backup is checked before it touches the disk (`saude/server`).
- **Never send personal data through a public CORS proxy.** Add a Vite and a Caddy proxy route.
- **`drive-backup` can read everything**, so it answers only the owner, takes changes only from the hub's
  own origin, and never returns the Google token. Nothing leaves for Drive unencrypted.
- Workflow actions are pinned to a commit; Dependabot (`.github/dependabot.yml`) proposes the updates.
  Only the `deploy` job sees secrets, so nothing from npm may run there.

## Known gotchas (cross-app)

- **Never run `git stash`, `git checkout -- .`, `git reset --hard` or `git clean` from
  anywhere inside this repo while the apps are running.** The repo root is `claude/`, so a
  stash "from `investment-tracker/`" still reverts **every** app's uncommitted source —
  and the live dev servers hot-reload the old code against data the new code saved. That
  is exactly how finance-tracker lost a month of entries on 2026-10-13 (details and the
  protections that now exist: `finance-tracker/CLAUDE.md` § Data safety). To compare
  against `HEAD`, use `git show HEAD:path` or `git worktree add`, never a stash. Commit
  early: a single "Initial commit" with large uncommitted work leaves nothing to fall
  back on. finance-tracker's data is mirrored to `~/.financa-backups`.

- event-scout's API listens on `127.0.0.1` only, accepts browser requests only from
  `:5175`/`:5176`, and allows one research run at a time with a 60s cooldown (each run
  is several paid Gemini calls).
- event-scout's Gemini key comes from `event-scout/server/.env` (`GEMINI_API_KEY`), with
  the Settings-screen key as a fallback. `event-scout/server/data.json` (user data and
  settings) and `.env` are gitignored. Never commit either.
- Saúde's personal health data lives in `saude/server/` (`data.json`, its `.*`
  temp/backup siblings, `backups/`, `photos/`, `documents/`) — all gitignored. Never
  commit any of it.
- The fitness sync server (`:8747`) only allows CORS from `:5178`, and `/pending` and
  `/ack` answer only on loopback. The webhook stays reachable over the LAN for the
  iPhone Shortcut. See `fitness-tracker/CLAUDE.md`.
- finance-tracker mixes `'finance-tracker'` and `'orbit-finance'` as its own message
  `source` depending on which file you're in — see §4.
- ~~The hub's `request-income-data` forward-to-finance fallback has no receiver in
  finance-tracker~~ — fixed: `ParentBridge.tsx` now listens for it and replies with a
  fresh `income-history` broadcast (see §4).
