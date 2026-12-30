# Orbit Hub — Dashboard Shell

## Quick start
```bash
PORT=5176 npm run dev   # → http://localhost:5176
npm run build           # tsc -b && vite build
npm test                # vitest (TZ=America/Sao_Paulo), see § Tests
npm run typecheck       # tsc -b --noEmit
```
`vite.config.ts`'s own fallback default is already `5176`, so unlike finance-tracker
there's no port-mismatch gotcha here — but the other apps hub embeds still need to be
running on their own ports for anything to show real data. See the root
`/Users/vpolianskyi/Projects/claude/CLAUDE.md` for the full multi-app map and
`../run-all.sh` to start everything at once (or `hub/README.md` / root
`.claude/launch.json` for starting apps individually).

## Stack
Vite + React 19 + TypeScript + Tailwind CSS v3 + React Router v7. No backend of its
own, no Zustand, no persisted app state beyond a couple of `localStorage` keys for
theme and last-visited sub-paths (see `src/utils/theme.ts` and `src/utils/routes.ts`).
Icons via `lucide-react`.

---

## What it does

Hub is the dashboard shell for the whole Orbit suite — two things, both visible in
`src/App.tsx`:

1. **Home (`/`, nav label "Início")** — `src/components/Home.tsx`, the family page. Top to
   bottom: a greeting for whoever is signed in (`useSignedInPerson`, "Casa <surname>") with chips
   for the warning-tone insights (`buildInsights()`, plain rules, no LLM); quick actions; four
   headline numbers (month income, what's left with a per-day budget, invested, medicines); money
   flow (income → categories, savings, what's left) and six months of earned vs. spent; portfolio
   trend + allocation; the medicine cabinet; today's food and habits; saved events. The pieces live
   in `src/components/home/`, the arithmetic in `src/utils/home.ts`. Charts are hand-drawn SVG (no
   chart library); their colors are the `--series-*` / `--status-*` CSS variables in `index.css`,
   stepped separately for dark mode. Below `sm` the flow chart is a list (its text would be too small).
   - **Quick actions** (`src/utils/quickActions.ts`): default order is how often each thing is done
     in the household's data; each person's clicks re-rank it (a score per action that halves every
     30 days, `localStorage['orbit:quick-usage:<person>']`). A click shows the app and posts
     `orbit:open` with the page to open (`?add=1` opens its add form) — root CLAUDE.md § 7.
     `pendingOpen.ts` resends if the iframe was still booting.
   - **Investido** uses the live-priced total, except when Investments only has its cost-based
     estimate (`valuation: 'stored'`): then the latest snapshot (`investedTotal()`).
2. **Embedded apps as tabs** — Goals, Finance, Investment, Events, Fitness, and Saúde are
   each the real running dev server for that app, shown full-page inside an `<iframe>`.
   Not a copy or read replica — interacting with an embedded app (marking a habit,
   logging an expense) is the real app doing the real thing.

**Note:** `buildInsights(goals, finance, investment, events, fitness, saude, now?)`
(`src/utils/insights.ts`) takes every app's summary; `now` defaults to `new Date()` and
exists so date-relative rules (Saúde follow-ups) are testable. (`goals` doubles as the old habits summary too —
see the `GoalsSummary` shape in `src/types/index.ts`, a superset of the retired
`HabitSummary`.)

---

## Routes

| Route | View | Component | Iframe? |
|---|---|---|---|
| `/` | Home | `src/components/Home.tsx` | no |
| `/goals` | Goals | `AppFrame` → `GOALS_URL` | permanently mounted |
| `/finance` | Finança | `AppFrame` → `FINANCE_URL` | permanently mounted |
| `/investment` | Investment | `AppFrame` → `INVESTMENT_URL` | permanently mounted |
| `/events` | Event Scout | `AppFrame` → `EVENTS_APP_URL` | loaded on demand |
| `/fitness` | Fitness | `AppFrame` → `FITNESS_URL` | permanently mounted |
| `/saude` | Saúde | `AppFrame` → `SAUDE_URL` | permanently mounted |
| `/settings` | Settings | `src/components/settings/SettingsPage.tsx` | no |

**Settings** opens from the avatar's menu (below `xl`) or the gear (from `xl`): language and theme for
everyone, and the Google Drive backup for its owner. `BackupSettings.tsx` holds the live status
(`useDriveBackup`: every second while a job runs, else every 30 s) and passes every change through one
`change()`; the service answers each with the new status. `useBackupAlert` puts a red dot on the
button when the backup needs the owner (`needsAttention()`: last run failed, disconnected, or the
recovery key not saved yet). Error codes become words in `i18n/dict/backup.ts` (`error.<CODE>`).
Service: `drive-backup/CLAUDE.md`.

Routing is a single catch-all `<Route path="/*" element={<Shell />} />` in `App()`
(`src/App.tsx` line ~167-175); `Shell()` itself derives which "view" is active from
`location.pathname` via `viewFromPath()` (line 30-33) — it just takes the first path
segment and falls back to `'dashboard'` for anything unrecognized, so sub-paths like
`/finance/budget` still resolve to the `finance` view (the embedded app's own router
owns everything after that).

---

## Iframe embedding architecture

**Three frame states** (`App.tsx` `FRAMES`): an app not opened yet is `FRAME_PARKED` (1x1 px, runs
only its bridges); once opened it is `FRAME_VISIBLE`, then `FRAME_HIDDEN`, which keeps the full size
so coming back needs no new layout. `hooks/useFrameQueue.ts` decides when each frame gets its `src`
(the opened app first, the rest one by one). The five summary hooks are thin wrappers over
`hooks/useSummaryBridge.ts`, which also remembers the last summary (`utils/summaryCache.ts`). See
root CLAUDE.md § Fast opening.

This is the part that's specific to hub and worth understanding before touching
`App.tsx`. Everything below lives in `Shell()`, `src/App.tsx`.

- **Two positioning styles, not two component types** — `FRAME_VISIBLE` and
  `FRAME_HIDDEN` are just CSS: visible is `position: fixed` filling the viewport below
  the header; hidden is shoved off-screen (parked frames are `1x1`, visited ones keep their size). Every always-mounted `AppFrame` is rendered unconditionally
  in the JSX — which style applies is decided per-render by comparing `view` to that
  frame's app id.
- **Finance, Investment, Fitness, Goals, and Saúde are always mounted, full stop** — they
  never unmount, they just toggle between `FRAME_VISIBLE` and `FRAME_HIDDEN`. This is
  deliberate: none of them has a backend the hub can read (Saúde has a server, but only
  its own frontend talks to it), so their dashboard summary data only
  exists via `postMessage` pushes from the live iframe (`type: 'summary'`, see root
  CLAUDE.md §5 "Dashboard summary push"). If their iframe unmounted while you looked at
  another tab, the hub's cached summary would go stale until you revisited that tab.
  Keeping them mounted lets `useFinanceBridge`/`useInvestmentBridge`/
  `useFitnessBridge`/`useGoalsBridge`/`useSaudeBridge` keep receiving pushes (and lets
  Saúde's attention badge update) in the background
  regardless of which tab is active. (Fitness's bridge just doesn't *start* pushing
  until its iframe has painted once client-side — the mount itself is unconditional
  same as the others.)
- **Only Events is conditionally rendered** — it only mounts once `/events` is actually
  visited, since it has its own backend and gets polled fresh on demand
  (`useEventsData`, keyed by `refreshKey`) rather than needing a live push.
- **Refs**: `financeRef`, `investmentRef`, `fitnessRef` and `saudeRef` are the
  `AppFrame`s given a `ref` — needed so the top-level `onMessage` listener (below) can
  reach into their `contentWindow` to relay messages *to* them (fitness and saude for
  the `body-profile` pair). Goals and Events never need to be posted to from the hub
  today, so they don't have refs — add one if a future feature needs the hub to relay
  something into their iframe.
- **`viewFromPath(pathname)`** — pure function, first path segment → `View`,
  defaulting to `'dashboard'` for anything unrecognized.
- **`Shell()`** — the actual component: owns `theme`, `refreshKey`, the two iframe
  refs, the relay cache ref (`RelayCache`: last income-history, last
  savings-contributions, last body-profile), the per-app `attention` counts (nav badges), the single
  `onMessage` listener (see next section), and renders the header nav + main content
  (dashboard or the six `AppFrame`s).
- **`AppFrame`** (`src/components/AppFrame.tsx`) — thin wrapper: bakes `initialPath`
  into the iframe `src` exactly once via `useRef` (so a hub refresh reopens the
  embedded app's last sub-path, but the embedded app's own router owns navigation from
  then on), and on `onLoad` posts an initial `orbit:theme` message (target origin =
  `targetOriginFor(src)`) so a freshly (re)loaded iframe doesn't flash the wrong theme
  before its own theme-sync code runs.

---

## Hooks (`src/hooks/`)

| Hook | Data source | Notes |
|---|---|---|
| `useFinanceBridge.ts` | `postMessage` listener (`source: 'finance-tracker'`, `type: 'summary'`) | Push-only, no fetch, no refresh needed — finance-tracker has no backend |
| `useInvestmentBridge.ts` | `postMessage` listener (`source: 'orbit-investment'`, `type: 'summary'`) | Same push pattern — investment-tracker has no backend |
| `useFitnessBridge.ts` | `postMessage` listener (`source: 'orbit-fitness'`, `type: 'summary'`) | Same push pattern; only starts receiving once the Fitness iframe has painted client-side once |
| `useSaudeBridge.ts` | `postMessage` listener (`source: 'orbit-saude'`, `type: 'summary'`) | Same push pattern. Saúde has its own server (`:8748`) but the hub never calls it. Missing payload fields fall back to empty defaults, so an older Saúde build can't crash the tile |
| `useGoalsBridge.ts` | `postMessage` listener (`source: 'orbit-goals'`, `type: 'summary'`) | Same push pattern — goals-tracker has no backend. Replaces the old `useHabitsData.ts`, which polled the retired `tracker` app's Express API (`GET :8743/api/data`) |
| `useEventsData.ts` | `fetch(GET ${EVENTS_API_URL}/api/events)` + `fetch(GET ${EVENTS_API_URL}/api/my-events)` | HTTP poll, re-fetches whenever `refreshKey` changes (bumped by the header's refresh button). The summary itself comes from the pure `deriveEventsSummary()` in `src/utils/eventsSummary.ts`: only `status` `interested`/`going` (or no status — legacy records) count as saved/upcoming, since event-scout stores "dismiss" as a my-event with `status: 'dismissed'`; `totalFound` excludes `source: 'manual'` events |
| `useTheme.ts` | `localStorage['orbit-theme']` (own copy) + `postMessage` both ways | Hub is the source of truth for theme while apps are embedded: on toggle, applies locally and broadcasts `orbit:theme` to every iframe (`broadcastToFrames()`, queries `document.querySelectorAll('iframe')` directly rather than using the refs); also listens for the same message type from any non-`orbit-hub` source (an embedded app's own theme toggle) and adopts it — only if the value is exactly `'light'`/`'dark'` (`isTheme()`). Broadcasts target each frame's own origin (from `frame.src`), never `'*'` |

Every `message` listener in hub (Shell's relay, `listenForRouteChanges`, all five
`use*Bridge` hooks, `useTheme`) returns early unless `isTrustedOrigin(e.origin)`
(`src/utils/origin.ts`) — see § Origin checks below.

The postMessage-based hooks (finance/investment/fitness/goals/saude) are pure listeners with
no polling — their data only updates when the embedded app is mounted, alive, and
actively pushing. The one remaining HTTP hook (events) is pull-based and only refreshes
on mount or when the user clicks the header's refresh icon (`RefreshCw`, bumps
`refreshKey`).

---

## Config (`src/config.ts`)

All six embedded-app URLs, each overridable via a matching `VITE_*` env var (falls
back to the hardcoded localhost port if unset):

| Constant | Env var | Default |
|---|---|---|
| `GOALS_URL` | `VITE_GOALS_URL` | `http://localhost:5179` |
| `FINANCE_URL` | `VITE_FINANCE_URL` | `http://localhost:5174` |
| `INVESTMENT_URL` | `VITE_INVESTMENT_URL` | `http://localhost:5177` |
| `EVENTS_APP_URL` | `VITE_EVENTS_APP_URL` | `http://localhost:5175` |
| `EVENTS_API_URL` | `VITE_EVENTS_API_URL` | `http://localhost:8745` |
| `FITNESS_URL` | `VITE_FITNESS_URL` | `http://localhost:5178` |
| `SAUDE_URL` | `VITE_SAUDE_URL` | `http://localhost:5180` |

`APP_URLS: Record<AppId, string>` maps each `AppId` to its iframe URL — used by
`utils/origin.ts` for both the trusted-origin set and hub → iframe target origins.

`EVENTS_APP_URL` (frontend, iframe src) and `EVENTS_API_URL` (backend, used by
`useEventsData`'s `fetch()` calls) are deliberately separate constants — event-scout is
the one app where hub both embeds the frontend *and* polls a backend directly.

---

## The relay: `src/utils/relay.ts` + Shell's `onMessage`

The one place in hub that relays messages *between* embedded apps (as opposed to the
per-hook listeners above, which only consume messages *for* the hub's own dashboard
state) is split in two:

- **`routeMessage(data, origin, cache) → RelayAction[]`** (`src/utils/relay.ts`) — pure
  decision logic, no side effects, fully unit-tested. **If you need to add a new relay
  case, add it here** (plus a test in `relay.test.ts`).
- **Shell's `onMessage`** (`src/App.tsx`) — just executes the actions:
  `forward` → `frames[to].current.contentWindow.postMessage(message,
  targetOriginFor(APP_URLS[to]))` (only `finance`/`investment`/`fitness`/`saude` have
  refs today); `navigate` → React Router; `cache-income` / `cache-savings` /
  `cache-body-profile` → mutate the `relayCache` ref; `attention` → update the `attention` state (nav badge).

Returns `[]` for anything from an untrusted origin or non-object data. Cases handled:

| Incoming (`source` / `type`) | Actions |
|---|---|
| `finance-tracker` / `income-history` | `cache-income` + `forward` → investment |
| `orbit-investment` / `request-income-data` | cached income-history → investment; if nothing cached, `forward` `{source:'orbit-hub', type:'request-income-data'}` → finance |
| `orbit-investment` \| `orbit-fitness` \| `orbit-goals` \| `orbit-saude` / `orbit:navigate` | `navigate(path ?? '/')` |
| `finance-tracker` / `salary-receipt` | `forward` → investment |
| `orbit-investment` / `savings-contributions` | `cache-savings` + `forward` → finance |
| `finance-tracker` / `request-savings-data` | cached savings-contributions → finance; if nothing cached, `forward` `{source:'orbit-hub', type:'request-savings-data'}` → investment |
| `orbit-fitness` / `body-profile` | `cache-body-profile` + `forward` → saude |
| `orbit-saude` / `request-body-profile` | cached body-profile → saude; if nothing cached, `forward` `{source:'orbit-hub', type:'request-body-profile'}` → fitness |
| `finance-tracker` / `finance-bills` | `cache-finance-bills` + `forward` → goals |
| `orbit-goals` / `request-finance-bills` | cached finance-bills → goals; if nothing cached, `forward` `{source:'orbit-hub', type:'request-finance-bills'}` → finance |
| `orbit-goals` / `hobby-bill` | `forward` → finance |
| `finance-tracker` / `hobby-bill-done` | `forward` → goals |
| any app source / `orbit:attention` | `attention` `{app, pending}` (pending floored, clamped ≥ 0; non-finite/non-number dropped) |

Theme sync (`orbit:theme`), route memory (`orbit:route`) and `summary` pushes each have
their *own* listener (`useTheme.ts`, `listenForRouteChanges()`, `use*Bridge`) and
produce no relay actions — they're consumed directly rather than relayed.

### Attention badge — `orbit:attention`

`{ source: '<app source>', type: 'orbit:attention', pending: number }`. Sent today by
Saúde (`pending` = expired medicines + medicines awaiting review); investment-tracker
only ever posts `0` now, to clear a badge left by an older build (root CLAUDE.md § 8). Shell keeps
`attention: Partial<Record<AppId, number>>` and renders a small count pill (`99+` cap)
on that app's nav button while `pending > 0`, colored with the app's accent from
`ATTENTION_BADGE` in `App.tsx` (literal Tailwind classes, each with a `dark:` variant).
Generic per `AppId` — any app can send it with its `APP_SOURCES` source string
(finance may also use `finance-tracker`). The sender clears it by posting `pending: 0`;
the hub never clears it on its own (e.g. visiting the tab doesn't reset it).

### Origin checks (`src/utils/origin.ts`)

- `isTrustedOrigin(origin)` — true only for the exact origins of `APP_URLS` (so the
  six embedded apps; not the hub itself, not the events or Saúde API, not a `127.0.0.1` alias).
  Every hub `message` listener checks it first.
- `targetOriginFor(url)` — `new URL(url).origin`, or `'null'` if unparsable. Every
  hub → iframe post uses it instead of `'*'`.
- The hub is the parent, so unlike the embedded apps it has no `parentOrigin()`.
- If you point a `VITE_*_URL` at a different host/port, the trusted set follows
  automatically.

---

## Notable files

| File | Purpose |
|---|---|
| `src/App.tsx` | Routing (`App()`), the nav header + attention badges, executing relay actions, and the iframe visibility logic (`Shell()`) |
| `src/utils/relay.ts` | `routeMessage()` — pure relay decision logic (see § The relay) |
| `src/utils/origin.ts` | `isTrustedOrigin()` / `targetOriginFor()` |
| `src/utils/eventsSummary.ts` | `deriveEventsSummary()` — pure derivation behind `useEventsData` |
| `src/utils/saude.ts` | `upcomingFollowUp()` (next exam/consultation, only within 30 days), `daysUntil()`, pt-BR date/expiry formatting — shared by the Saúde tile and its insights |
| `src/components/AppFrame.tsx` | `forwardRef` iframe wrapper — bakes in `initialPath` once, posts initial theme on load |
| `src/components/Home.tsx` + `src/components/home/` | The home page (see § What it does) |
| `src/utils/home.ts` | Greeting/names, `moneyFlow()`, `investedTotal()`, `portfolioChange()`, `spreadLabels()`, money formatting |
| `src/utils/quickActions.ts` | Quick actions, usage ranking and storage |
| `src/utils/pendingOpen.ts` | When to resend a quick action's `orbit:open` |
| `src/utils/insights.ts` | `buildInsights()` — all the rule-based dashboard logic, including the two cross-app rules (leisure budget vs. saved events; overdue bills vs. upcoming event) |
| `src/utils/theme.ts` | Shared theme protocol constants/types (`ORBIT_MESSAGE_SOURCE`, `THEME_MESSAGE_TYPE`, `ROUTE_MESSAGE_TYPE`) + `localStorage` helpers |
| `src/utils/routes.ts` | `APP_SOURCES` map, `getLastPath`/`setLastPath`, `listenForRouteChanges()` |
| `src/types/index.ts` | All summary/insight shapes shared across hooks + components |
| `src/config.ts` | The `VITE_*`-overridable embedded-app URLs + `APP_URLS` |

---

## Cross-app communication

Full protocol (message shapes, all senders/receivers, known gaps and inconsistencies)
lives in the root `/Users/vpolianskyi/Projects/claude/CLAUDE.md` — read that before
adding or debugging anything below. Quick reference for hub's own role:

**Sends:**
- `orbit:open` — a home quick action asks finance/investment/fitness/goals/saude to open a page
  (root CLAUDE.md § 7)
- `orbit:theme` — broadcast to every iframe on toggle (`useTheme.ts`), plus once per
  iframe on load (`AppFrame.tsx`)
- `request-income-data` — forwarded to finance-tracker's iframe when investment asks
  and the cache is empty (finance-tracker's `ParentBridge` replies with a fresh
  `income-history`)
- `request-savings-data` — forwarded to investment-tracker's iframe when finance asks
  and the savings cache is empty
- `request-body-profile` — forwarded to fitness-tracker's iframe when Saúde asks and the
  body-profile cache is empty (fitness's `BodyProfileBridge` replies with a fresh
  `body-profile`)

**Receives (terminal — consumed by a hook/util, not relayed further):**
- `summary` from `finance-tracker` / `orbit-investment` / `orbit-fitness` /
  `orbit-goals` / `orbit-saude` → `useFinanceBridge` / `useInvestmentBridge` /
  `useFitnessBridge` / `useGoalsBridge` / `useSaudeBridge`
- `orbit:theme` from any non-`orbit-hub` source → `useTheme.ts`
- `orbit:route` from any known `orbit-*` app source → `listenForRouteChanges()`
  (`src/utils/routes.ts`)
- `orbit:attention` from any app → Shell's `attention` state → nav badge

**Relays (received on one iframe/hub, forwarded to another — decided by
`routeMessage()` in `src/utils/relay.ts`, executed by `Shell()`):**
- `income-history` (finance → investment)
- `request-income-data` (investment → hub cache, or hub → finance as fallback)
- `salary-receipt` (finance → investment)
- `savings-contributions` (investment → finance, cached) / `request-savings-data`
  (finance → hub cache, or hub → investment as fallback)
- `body-profile` (fitness → saude, cached) / `request-body-profile` (saude → hub cache,
  or hub → fitness as fallback)
- `orbit:navigate` (investment/fitness/goals/saude → hub's own router)

---

## Tests

Vitest 3 + jsdom. `npm test` runs `TZ=America/Sao_Paulo vitest run`; config in
`vitest.config.ts` (default environment `node`; files that need `window`/`localStorage`
opt in with a `// @vitest-environment jsdom` docblock). Test files live next to the
code (`src/**/*.test.ts`) and are typechecked by `tsc -b` along with the app, so import
vitest globals explicitly. `src/test/renderHook.ts` is a tiny `createRoot` + `act`
helper for hook tests (no @testing-library dependency).

| File | Covers |
|---|---|
| `utils/relay.test.ts` | Every relay family, cached replies vs. forward fallbacks, `orbit:attention`, untrusted origins dropped, theme/route/summary produce no actions |
| `utils/insights.test.ts` | Every `buildInsights()` rule and its thresholds (fixed `now` for the Saúde follow-up window) |
| `utils/saude.test.ts` | `daysUntil` calendar-day math (after 21:00, year rollover), the 30-day follow-up window, pt-BR date/expiry formatting |
| `utils/eventsSummary.test.ts` | Dismissed/visited excluded, legacy no-status records, manual events out of `totalFound`, sort/cap |
| `utils/routes.test.ts` | `listenForRouteChanges` with fake `MessageEvent`s → localStorage, untrusted origin ignored |
| `utils/theme.test.ts` | `isTheme`, stored/OS-preference fallback, `applyTheme` |
| `utils/origin.test.ts` | Exact trusted-origin set, `targetOriginFor` |
| `hooks/bridges.test.ts` | All five summary bridges reject untrusted origins; `useSaudeBridge` ignores other sources/the API origin and fills missing fields; `useTheme` origin + value validation and per-frame target origins |
| `utils/home.test.ts` | Greeting/names, money flow (top categories, "Outros", overspend, old payloads), stored-vs-live investment total, label spreading, formatting |
| `utils/quickActions.test.ts` | Default order, usage re-ranking with 30-day half-life, per-person storage, junk in storage |
| `utils/pendingOpen.test.ts` | Resend/done/give-up for a quick action sent to a booting iframe |
| `hooks/useCountUp.test.ts` | Easing, re-targeting, reduced motion, unmount cleanup (manual rAF clock) |
