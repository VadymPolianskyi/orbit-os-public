# Fitness — Food/Workout/Body Tracker SPA

## Quick start
```bash
PORT=5178 npm run dev   # → http://localhost:5178
npm run build            # production build check (tsc -b && vite build)

# Optional — only needed for Apple Health workout sync (see § below):
cd server && npm install && PORT=8747 npm start   # → http://localhost:8747
```
`vite.config.ts`'s own fallback default is already `5178`, so unlike finance-tracker
there's no port-mismatch trap here — but set `PORT` explicitly anyway to match what
`run-all.sh` / `hub/src/config.ts` expect.

This app is one piece of a larger suite — see
`/Users/vpolianskyi/Projects/claude/CLAUDE.md` for the full multi-app map, port list,
and cross-app `postMessage` protocol before touching anything that talks to `hub`.

## Stack
Vite + React 19 + TypeScript + Tailwind CSS v3 + Zustand v5 + Recharts + date-fns +
React Router v7 (confirmed from `package.json`). No backend for the app itself — but
see § Apple Health sync below for a small, optional, purpose-built companion Express
server (`server/`) that exists solely to receive workouts from an iOS Shortcut. It is
not a general backend: the app still has no database, no server-rendered routes, and
still talks to `hub` only via `postMessage`, exactly as documented in the root
`CLAUDE.md`. `hub` does not know this server exists and never calls it.

- **Accent color: orange** (`orange-500`/`orange-600`, `bg-orange-50 dark:bg-orange-400/10`
  for tinted surfaces) — every other Orbit app has its own accent; this is fitness's.
- **Persistence is split across two mechanisms**, unlike every other Orbit app which is
  pure `localStorage`:
  - Everything except photos: `localStorage` via Zustand `persist` (see § Zustand stores).
  - Body-progress photos: **IndexedDB**, via `src/utils/photoDb.ts` (database
    `fitness-photos`, object store `photos`, keyed by `id`), wrapped for React by
    `src/hooks/usePhotos.ts`. Photos are data-URLs
    (base64-encoded images, easily hundreds of KB–several MB each) — localStorage has a
    ~5–10MB total quota shared across every key, so a handful of photos would blow the
    budget and risk corrupting every other store's data on a quota error. IndexedDB has
    no such tight ceiling and is built for exactly this (binary/large blobs), so
    photos use their own dedicated DB instead of going through any Zustand
    store. `BodyPhoto.dataUrl` (`src/types/index.ts`) is explicitly commented "stored
    in IndexedDB" for this reason.
  - `photoDb.ts` opens **one cached connection** (`getPhotoDb()`), reused by every
    call; a failed open isn't cached (next call retries), and the cache is dropped on
    `onversionchange`/`onclose`. All helpers (`loadPhotos`, `putPhoto`,
    `deletePhotoById`, `replaceAllPhotos` — clear + put in one transaction,
    `countPhotos`) return rejecting promises, never throw. `usePhotos()` catches those
    into an `error` string (shown as a dismissible banner in `PhotoGallery`);
    `addPhoto`/`deletePhoto` resolve to `false` on failure instead of crashing.

## Accounts: your own data, the other person's view only

Each person has their own document in `sync-server` (`fitness/<person>`, keys = the six
stores below; photos stay in this device's IndexedDB). See root `CLAUDE.md` § Accounts and sync.
- **View switch** (sidebar, `src/sync/ViewSwitch.tsx`): "Dados de: Vadym · Joyce". Picking
  the other person saves my pending changes first (`switchView` refuses while they can't be
  saved), remembers the choice per tab in `sessionStorage['orbit-fitness-view']` and reloads
  with their document, **read-only**: the sync client never saves it, `ReadOnlyBanner`
  ("Vendo os dados de Joyce — somente leitura", "Voltar para os meus") blocks every form
  submit, `ConfirmDialog` disables its confirm button, and `PhotoGallery` shows a note
  instead of this device's photos. `useReadOnly()` (`src/sync/useSyncStatus.ts`) is the hook
  for anything new that edits data. A new tab always opens your own data.
- Offline after viewing someone: the client remembers who was signed in
  (`orbit-sync:fitness:me`) and keeps the other person's data read-only until online.
- **Apple Health queue and Saúde body profile are Vadym's** (`WORKOUT_SYNC_PERSON` /
  `BODY_PROFILE_PERSON` in `appSync.ts`): `App.tsx` mounts the workout poller and
  `BodyProfileBridge` only on his own data, and `FitnessBridge` (hub summary) not while
  viewing. In production fitness-sync also answers `/pending` and `/ack` only to
  `WORKOUT_SYNC_USERS` (his logins, from the `Remote-User` / `Remote-Email` Caddy sets).
- Tests: `src/sync/fitnessAccounts.test.tsx`, `server/server.test.js` (WORKOUT_SYNC_USERS).

## Apple Health sync (workouts)

Apple doesn't expose a web API into HealthKit, so this app can't read Apple
Fitness/Health data directly. Instead there's a small companion Express server
(`server/`, port **8747**, `server/server.js`) that receives workouts pushed by an
**iOS Shortcuts automation** and holds them in a queue until the app itself polls and
imports them. Same flat-file `data.json` pattern as `event-scout/server` (load once at
boot, atomic write-through on every mutation) — no database.

**Data flow**: iOS Shortcut fires on a new Health workout → `POST
/api/workouts/webhook` on the Mac running `server/` → stored with `delivered: false` →
the app's `src/hooks/useWorkoutSync.ts` (mounted once, in `App.tsx`) polls `GET
/api/workouts/pending` every 20s → for each one, calls `useWorkoutStore().addSession()`
then `POST /api/workouts/:id/ack` to mark it delivered so the next poll doesn't
re-import it. Which pending workouts become sessions is decided by the pure
`planWorkoutImport()` (`src/utils/workoutSync.ts`): every imported session carries the
server `id` as `WorkoutSession.syncId` and Apple's UUID as `externalId`, and a pending
workout matching either on an existing session is skipped (but still acked). So a
failed ack, a second tab (standalone + hub iframe), or a reset `data.json` re-offering
the same Health workout can never double-import it. A non-OK ack response fails the
poll (status → `offline`); the next poll just re-acks. Sync status (`connected`/`offline`/`idle`) lives in an **ephemeral,
non-persisted** Zustand store, `src/store/workoutSyncStore.ts`, and is surfaced as a
small status panel on the Settings page (`src/pages/Settings.tsx`).

**This is inherently local-network-only** — there is no cloud relay, matching the rest
of the suite's "no shared backend" philosophy. Workouts only sync while (a) `server/`
is running on this Mac and (b) the iPhone is on the same Wi-Fi as it. If either isn't
true, the Shortcut's POST just fails (or the app's poll shows "Server not reachable")
— nothing queues client-side to retry later once the phone was somewhere else.

**Webhook payload** (`POST /api/workouts/webhook`, `Content-Type: application/json`):
```json
{ "type": "Running", "date": "2026-08-12T07:30:00Z", "durationSec": 1800, "caloriesBurned": 320, "externalId": "<Health workout UUID>" }
```
- `date`/`startDate` — ISO datetime or bare `YYYY-MM-DD`; truncated to date-only
  (`WorkoutSession.date` has no time component).
- `durationMin` or `durationSec` or `duration` (seconds, matching Shortcuts' raw
  workout-duration output) — required, must be positive.
- `type` or `activityType` — Apple's `HKWorkoutActivityType` display name (e.g.
  "Running", "Traditional Strength Training"), mapped to this app's `ActivityType` via
  `TYPE_MAP` in `server.js` (best-effort substring match; unrecognized → `'other'`).
  `'muaythai'` and `'surfing'` have no Apple Health equivalent and are never produced
  by this mapping — those stay manually logged.
- `caloriesBurned` or `calories` — optional; imported sessions always get
  `caloriesEstimated: false` (a real watch/Health value, not this app's own estimate).
- `externalId` — optional but recommended (Health's workout UUID); used server-side to
  dedupe a retried/re-fired automation so it can't create a duplicate session.
- `X-Webhook-Secret` header — required only if `server/.env`'s `WEBHOOK_SECRET` is
  set (copy `server/.env.example`). Left unset, the server logs one startup warning
  and accepts requests from anyone on the LAN — fine for casual home use, but set it
  if that's a concern.
- **Validation is strict** (`parseWorkoutBody()` in `server.js`): the body must be a
  JSON object; durations and calories accept a number *or* a numeric string
  (`"1800"`), and anything non-finite, negative, or non-numeric is a 400; `name`,
  `type`/`activityType` and `externalId` must be strings of at most 200 characters.
  Malformed JSON gets a 400 `{ "error": "invalid JSON body" }` (413 when over the 1 MB
  limit) rather than Express's HTML error page.

**Server access rules** (who may call what):
- The server listens on all interfaces, because the phone reaches the webhook over
  the LAN.
- **CORS is an allowlist**: `http://localhost:5178` and `http://127.0.0.1:5178`
  (override with `ALLOWED_ORIGINS`, comma-separated). Any request carrying some other
  `Origin` header gets a 403 with no CORS headers, so a random website open in the
  Mac's browser can't read or ack the queue. The iOS Shortcut isn't a browser and
  sends no `Origin`, so CORS doesn't affect it.
- `GET /pending` and `POST /:id/ack` are **loopback-only** (`requireLoopback`: the
  socket address must be `127.0.0.1`/`::1`). Only the frontend on this same Mac ever
  calls them; other LAN devices can only push to the webhook.
  `LOOPBACK_ONLY=false` turns this off for the deployment (`deploy/`), where every
  request comes from the reverse proxy and its login gate protects these two routes.
  There the frontend reaches the server at `VITE_WORKOUT_SYNC_URL`
  (`https://fitness.orbitos.live`), and the Shortcut posts to
  `https://fitness.orbitos.live/api/workouts/webhook` from anywhere, `WEBHOOK_SECRET`
  being required (see root `docs/DEPLOYMENT.md`).
- `WEBHOOK_SECRET` is checked **only on the webhook**. `/pending` and `/ack` don't
  check it: the frontend has no field for the secret, and loopback-only is already
  stricter for those routes. If they ever need to be reachable off-machine, add a
  persisted secret to the Settings page and send it as `X-Webhook-Secret` from
  `useWorkoutSync.ts` first.
- `DATA_FILE` env var overrides the `server/data.json` path (the tests point it at a
  temp file). `loadData()` treats a file whose `workouts` isn't an array as empty, and
  backs up + starts fresh on unparseable JSON.

**One-time iOS Shortcuts setup** (do this on the iPhone; there is no way to automate
this part from the codebase):
1. Shortcuts app → **Automation** tab → **+** → **Create Personal Automation** →
   scroll to **Health** → choose the "Workout" sample-type trigger (exact wording
   varies slightly by iOS version) → **Next**.
2. Add action **"Get Details of Health Sample"** on the automation's input (gives you
   magic variables: Workout Type, Start Date, Duration, Total Calories Burned, UUID —
   names vary slightly by iOS version).
3. Add action **"Dictionary"**, building the JSON payload above from those magic
   variables (`type` ← Workout Type, `date` ← Start Date, `durationSec` ← Duration in
   seconds, `caloriesBurned` ← Total Calories Burned, `externalId` ← UUID).
4. Add action **"Get Contents of URL"**: URL = `http://<your-Mac's-LAN-IP>:8747/api/workouts/webhook`
   (not `localhost` — that resolves to the phone itself), Method = **POST**, Headers =
   `Content-Type: application/json` (+ `X-Webhook-Secret: <your secret>` if set),
   Request Body = the Dictionary from step 3, as JSON.
5. In the automation's settings, turn **off** "Ask Before Running" so it fires
   silently in the background.
6. Your Mac's LAN IP changes if it reconnects to Wi-Fi — if syncing silently stops
   working, check whether the IP in the Shortcut still matches (`ipconfig getifaddr en0`).

## Backup (Settings → Data → "Export full backup" / "Import backup")

One JSON file with **every persisted store plus every body photo** (`dataUrl`s are
already base64, so they're embedded as-is — expect multi-MB files).
Payload: `{ app: 'fitness-tracker', version: 1, exportedAt, foodEntries,
workoutSessions, bodyEntries, profile, goalTargets, supplementEntries, goals, recipes,
photos }`.
- `src/utils/exportImport.ts` (pure): `buildBackupPayload`, `backupFilename`,
  `downloadJSON` (anchor attached to the body; object URL revoked after 10s — revoking
  synchronously after `click()` can cancel the download), `readBackupFile`,
  `validateBackup(json)` → `{ ok: true, data } | { ok: false, error }` (English
  message, shown as-is), `backupCounts`/`describeBackup` for the confirm/success text.
  Validation is strict: every section is required, required fields and dates
  (`YYYY-MM-DD`) are type-checked, optional fields are checked when present, enums that
  index label lookups (meal, activity type, goal type/direction, photo side, profile
  enums) must be known values, ids are unique per section, recipe ingredients are
  checked, and photos must be `data:image/…`.
- The **pre-v1 export** (unversioned `{food, body, workouts, supplements, goals}` of raw
  persisted blobs, no recipes/photos) is refused with a specific message rather than
  half-restored.
- `src/store/backup.ts`: `snapshotStores()` / `applyStores()` (plain `setState`, persist
  writes through), `exportFullBackup()`, `importFullBackup(data)` — photos are replaced
  **first** (single IndexedDB transaction), so if that fails nothing has changed.
- `Settings.tsx`: pick file → validate (inline error) → `ConfirmDialog` with the
  per-section counts and an explicit "replaces all current data, including photos"
  warning → import → inline success message, and the profile form is re-seeded from
  the restored profile (otherwise the next "Save profile" would overwrite it).

## Confirming deletes (`src/components/shared/ConfirmDialog.tsx`)

Every delete of persisted data asks first: food entries (`MealGroup`), workouts
(`WorkoutCard`), body measurements (`Body.tsx`), photos (`PhotoGallery` — copy says
it can't be undone), goals (`GoalCard`), recipes (`Recipes.tsx`, PT copy to match that
page), supplement logs (`SupplementRow`), goal-history entries (`Settings.tsx`), and
the backup import. The dialog is portaled, `role="dialog"`/`aria-modal`, focuses
Cancel, and Escape/backdrop cancel. Pattern: hold the pending item in state, render the
dialog conditionally, `onConfirm` deletes and clears it. Removing a row inside an
unsaved form (exercise sets, recipe ingredients) is deliberately not confirmed.

## Tests

```bash
npm test            # frontend — vitest, TZ=America/Sao_Paulo
npm run typecheck   # tsc -b --noEmit
cd server && npm test   # server — vitest + supertest against a temp DATA_FILE
```
Frontend tests live next to the code as `*.test.ts` (node environment by default;
store and bridge tests opt into jsdom with a `// @vitest-environment jsdom` docblock).
They cover `utils/` (goals scoring, goal targets, macros, health metrics, calorie
estimate, dates, `workoutSync` dedupe, backup payload/validation, `photoDb`
connection caching/errors via a fake `IDBFactory`), every persisted store's `migrate`
helper (exported for that purpose), `store/backup.ts` (round trip; `photoDb` is
mocked since jsdom has no IndexedDB), `ConfirmDialog` (a11y, focus, Escape — rendered
with `react-dom/client` + `act`, no Testing Library), `bridge/orbitHub.ts`, and the
body-profile bridge (`bridge/bodyProfile.ts`'s pure builder + `BodyProfileBridge`
rendered the same way: push on mount/change, no re-send for unrelated edits, reply to
the hub's request, untrusted origins and standalone ignored). `server/server.test.js` covers
webhook validation, the secret, the pending → ack flow, `loadData` robustness, and
CORS. `server.js` exports `app` and only calls `listen()` when run directly.

## Goals (`src/utils/goals.ts`, `src/hooks/useGoalValues.ts`)

**`horizon` is not cosmetic grouping — it changes the scoring.** It's derived from the
type (`goalHorizon()`), never stored:

- **daily / weekly** — reset every period, scored as *usage of a target*. A `max` goal
  here is a **budget**, so being under it mid-period is `in_progress`, never `achieved`
  — you only satisfy a daily calorie ceiling once the day is over. Exceeding it is `over`.
- **long_term** — scored against where the user *started*. `direction: 'reach'` uses
  `Goal.baseline` (captured at creation) so 85 → 90 kg reads 78% at 88.9 kg instead of
  claiming success. A long-term `max` (e.g. "keep body fat under 15%") *is* a standing
  state, so there being-under-target genuinely is `achieved`.

`evaluateGoal(goal, current, hasData)` returns a `GoalProgress`: `pct` (clamped, safe as
a bar width), `rawPct` (uncapped, so a blown budget reports 110%), a `GoalStatus`
(`achieved | in_progress | over | no_data`) and a plain-language `detail` string. The
`hasData` flag separates "measured zero" from "never measured" — a long-term goal with
no body entries must not be scored as if the user weighed 0 kg.

`useGoalValues()` computes the live value for **all** types in one pass (so `Goals.tsx`
doesn't call a hook per card) and also exposes `baselineAt(type, startDate)`, which
back-fills a baseline for `reach` goals created before the field existed by reading the
body log as of the goal's start date. Every surface that renders a goal must run it
through the exported `resolveBaseline(goal, baselineAt)` first, or Today and the Goals
page will disagree on the same goal's percentage.

Goals render in two places from the same scoring: `GoalCard` (full card, Goals page)
and `GoalMiniList` (compact rows, Today page). They share `statusStyles.ts` so a status
never renders in different colors on different screens.

**The original bug, for context:** `GoalForm` used to derive `direction` from a
hardcoded `DIRECTION_MAP` with no UI to override it, and mapped the body-measurement
goals to `'max'`. The old `evaluateGoal` returned a flat `100` whenever
`current <= target`, so a 90 kg target read "Achieved" at 88.9 kg and a 3200 kcal target
read 100% before anything was eaten. Direction is now **user-selectable** per goal
(`allowedDirections()` limits the options that make sense per type, `defaultDirection()`
seeds it — calorie intake keys off `profile.bodyGoal`, since bulking means "at least"
and cutting means "at most"). `goalStore`'s **v0 → v1 migration** rewrites the three
body-measurement types to `'reach'`, because no pre-v1 goal has a direction the user
actually chose.

## Supplements (`src/hooks/useSupplementStats.ts`)

The same supplement is often logged **several times a day** (e.g. Omega-3 3×1.4 g), so
every visualization is keyed on **dose count per day**, never on taken/not-taken. The
history grid previously built a `Set` of dates, which made one dose and three
indistinguishable — that's the bug this hook exists to prevent recurring.

`useSupplementStats(windowDays)` returns one `SupplementSeries` per name with a
`SupplementDay[]` (`doses`, summed `amount`, `unit`, `mixedUnits`) plus `maxDoses`,
`daysTaken`, `totalDoses`, `avgDosesPerTakenDay`, `currentStreak`, `longestStreak` and
`adherencePct`. Two details worth knowing:

- **Amounts are only summed within a single unit.** Adding 1.4 g to 2 scoops would be
  meaningless, so a day mixing units sets `mixedUnits` and its amount is suppressed in
  the label (`describeDay` falls back to the dose count alone).
- **`currentStreak` skips an empty *today*** rather than breaking on it — it's still
  early in the day, and a live streak shouldn't read as broken until the day is over.

Two consumers, both driven off this hook so they can't disagree:

| Surface | Encoding | Why |
|---|---|---|
| `SupplementTimeline` (Supplements page, 30 days) | fixed-height cell split into `maxDoses` segments, filled bottom-up | cells are wide enough to count segments — exact dose count is readable |
| `SupplementConsistency` (Progress page, 12 weeks) | one thin column per day, opacity scaled by `doses / maxDoses` | 84 columns are too narrow for segments, so intensity carries the count |

`MAX_SEGMENTS` (6) caps the segmented rendering; above that the fill is scaled
proportionally so a full bar still means "the most doses in the window".

## Anthropometric assessments (`src/utils/anthropometry.ts`, `components/body/BodyComparison.tsx`)

A clinic's skinfold/circumference report (Dr. Thor Gomes Schmidt) is stored as ordinary
`BodyEntry`s, so it shares the weight chart and every body-fat/waist goal. **Only measured
values are stored.** Fat/lean mass, lean %, waist-hip ratio, sum of skinfolds and arm
muscle/fat areas (AMB/AGB) are computed by `deriveBody()`; the tests check them against the
report's printed figures, so the formulas are the clinic's. BMI is computed from
`profile.height` and is skipped while the height is unset. `BodyComparison` (top of Body →
Measurements) puts the two most recent entries that have skinfolds side by side with deltas.

**`bodyStore` v1 → v2 enters the report's two assessments (28/08 and 06/11/2026)** via
`mergeReportEntries`: a date that already has an entry is completed, never overwritten, and
re-running it changes nothing. Being a persist migration, it runs only on an existing v1
`fitness-body` in that browser's localStorage, never on a fresh one. To add a future report,
log it through the Log measurement form (it has the skinfold/thigh/arm fields).

## Estimating burned calories (`src/utils/calorieEstimate.ts`)

Muay Thai is trained without a watch, so its sessions have no recorded burn. Rather
than hardcoding a kcal/min, the estimator **calibrates on the user's own logs**:

1. Every activity has a MET from the 2011 Compendium of Physical Activities
   (`ACTIVITY_MET`). Muay Thai = **10.3**, code 15425 "martial arts, moderate pace
   (judo, jujitsu, karate, kickboxing, tae kwon do)" — the closest listed entry, between
   sparring (7.8) and boxing-in-ring (12.8).
2. `deriveKcalPerMetMin()` takes every session that has **both** a duration and a
   watch-recorded calorie figure, computes that activity's observed kcal/min, divides by
   its MET, and averages the results **weighted by minutes logged**. That yields the
   user's personal kcal per MET-minute — the term that would otherwise be a guess.
3. `estimateCalories(type, durationMin, sessions, weightKg?)` returns
   `MET × kcalPerMetMin × durationMin`, plus the samples it used so the UI can show the
   derivation. Falls back to bodyweight (`MET × 3.5 × kg / 200`, the ACSM formula), then
   to 75 kg, and reports which via `basis`.

**The `excludeType` guard matters:** when estimating Muay Thai, Muay Thai sessions are
excluded from the calibration set. Without it, previously-estimated sessions would feed
back into the average and permanently lock in the first guess.

Anything the estimator fills in is marked `caloriesEstimated: true`, so the Progress
tiles can report how much of the total burn is estimated versus measured. A user-typed
figure always wins — the form only offers an estimate when the calories field is empty.

`workoutStore.ts`'s **v0 → v1 migration** (`migrateMuayThai`) retypes pre-existing Muay
Thai sessions — matched on name/note via a deliberately narrow regex (`muay thai`,
`thai box`, `boxe tailandês`; **not** bare "MT" or "boxing", which have common
non-Muay-Thai readings) — and backfills their calories. Retyping happens for all
sessions *before* any estimation, so a session still typed `gym` can't pollute the gym
calibration it's about to be measured against.

## Coach (`/coach`)

`utils/plateAdvice.ts` (pure, tested) turns the last two weeks of the food log, today left out, into
"bigger / smaller" portions: WHO's 400 g of vegetables and fruit, free sugars under 10% of energy,
and the person's own calorie and protein goals. Today shows the top of it (`CoachStrip`). The AI
review and questions (`src/ai/`) get `coachFacts()`: averages, no name or photos. They are hidden
when viewing the other person's data.

## Pages/routes (`src/App.tsx`)

| Route | Page (`src/pages/`) | What it shows |
|---|---|---|
| `/` | `Today.tsx` | Health Metrics panel, goal readout (`GoalMiniList`), today's calorie/macro summary + plate-composition breakdown, today's food list, today's workouts — quick-add buttons for both |
| `/food` | `FoodLog.tsx` | Date-navigable food log: calorie/macro/protein-goal summary, plate composition, 30-day calories history chart, meal-grouped entry lists (breakfast/lunch/dinner/snack/dessert/alcohol/other) |
| `/recipes` | `Recipes.tsx` | CRUD for reusable `Recipe`s (name + ingredient list built from the food catalog + optional serving unit); recipes become searchable, loggable items in Food Log |
| `/workouts` | `Workouts.tsx` | Workout log grouped by day (newest first) with per-day totals, sticky day headings, month separators and an activity-type filter; log-workout form |
| `/body` | `Body.tsx` | Weight-over-time chart, tabbed measurements list (weight/body fat/chest/waist/hips) vs. photo gallery (front/back/left/right, compare mode) |
| `/supplements` | `Supplements.tsx` | Date-navigable supplement log (creatine, whey, omega-3, etc.) + timeline view |
| `/goals` | `Goals.tsx` | Goal cards grouped into Daily / Weekly / Long term, each scored live against the log — see § Goals below |
| `/progress` | `Progress.tsx` | Training-load tiles (sessions/burn/time/active days/rest days/best streak), 12-week training calendar, 12-week burned-calories stack, 10-week workouts/week, 30-day calories vs. goal, all-time weight trend |
| `/settings` | `Settings.tsx` | Profile (height/birth year/gender/body goal/activity level), BMI/BMR/TDEE-based "Calculate recommended goals" button, manual calorie/protein goal overrides, data counts + full backup export/import (see § Backup) |

## Key data model (`src/types/index.ts`)

```typescript
FoodEntry    id/date/meal/name/calories/protein?/carbs?/fat?/note?
             grams?          // actual grams logged, when picked from the catalog
             per100g?        // FoodPer100g snapshot — enables live recalc when editing
             category?       // FoodCategory — plate composition, see below
             categoryBreakdown?  // Partial<Record<FoodCategory, number>> — mixed dishes only

FoodCategory = 'vegetable' | 'fruit' | 'protein' | 'carb' | 'massa' | 'sweet' | 'fat' | 'other'
             // composition of the plate (what it's made of), independent of MealType
             // (which is about occasion/timing — breakfast/lunch/dinner/snack/dessert/alcohol/other)

WorkoutSession   id/date/type(ActivityType)/name/durationMin/caloriesBurned?/note?/exercises?
                 caloriesEstimated?  // true = this app estimated it, not a watch reading
ActivityType     gym | muaythai | surfing | running | walking | hiking | cycling | swimming | hiit | yoga | other
Exercise         name + sets: ExerciseSet[]
ExerciseSet      reps?/weight?/note?

BodyEntry    id/date/weight?(kg)/bodyFat?(%)/chest?/waist?/hips?(cm)/note?
             thigh?/arm?(cm, right side, arm relaxed)/bodyDensity?
             skinfolds?   // Partial<Record<SkinfoldSite, mm>> — triceps, midaxillary, chest,
                          // abdominal, suprailiac, subscapular, thigh
BodyPhoto    id/date/side?(PhotoSide: front|back|left|right)/dataUrl(IndexedDB)/note?
Profile      height(cm)/birthYear?/name?/calorieGoal?/proteinGoal?/bodyGoal?/gender?/activityLevel?

Recipe             id/name/servingName?/ingredients: RecipeIngredient[]/note?
RecipeIngredient   id(nanoid)/foodId(→FOOD_DATABASE)/foodName(denormalized)/grams
                   caloriesPer100g/proteinPer100g/carbsPer100g/fatPer100g  // snapshot at add-time

SupplementEntry   id/date/name/amount/unit(g|mg|ml|scoop)/note?
Goal              id/type(GoalType)/target/direction(GoalDirection)/startDate/baseline?/note?
GoalDirection     min (at least) | max (at most — a budget) | reach (converge from baseline)
GoalHorizon       daily | weekly | long_term        // derived from type, never stored
GoalType          daily:     daily_calories | daily_protein | daily_carbs | daily_fat
                             daily_calories_burned | daily_active_minutes
                  weekly:    weekly_workouts | weekly_active_minutes
                             weekly_calories_burned | weekly_rest_days
                  long_term: weight_target | body_fat | waist_target | total_workouts
```

### The `category` / `categoryBreakdown` pattern (distinctive — read before touching food data)

Every `FoodItem` (in `src/data/foodDatabase.ts`) and every `FoodEntry` always has exactly
**one dominant `category`** — this is never optional and never a distribution. For a plain
ingredient (chicken breast, rice, banana) that's the whole story: one category, no breakdown.

`categoryBreakdown` is a **separate, optional** field that only exists for *mixed dishes* —
sandwiches, salads, soups, recipes — where the single `category` alone would lose
information. It's a `Partial<Record<FoodCategory, number>>` of **percent of calories**
per category, summing to ~100 (e.g. a turkey sandwich might be
`{ protein: 35, carb: 30, fat: 25, vegetable: 10 }`). When a `categoryBreakdown` is
present, `category` is still set — to whichever entry in the breakdown is the largest —
so every consumer that only knows about the single-category field still gets a sane
answer; only UI that specifically wants the fuller picture (the plate-composition dot's
tooltip, `PlateBreakdown.tsx`) reads `categoryBreakdown`.

Three functions in `src/data/foodDatabase.ts` do the real work:
- `calcRecipeTotals(ingredients)` — sums a `RecipeIngredient[]` into total calories/macros/grams.
- `categoryBreakdownFromIngredients(ingredients)` — builds a recipe's own breakdown by
  weighting each ingredient's category (or, if the ingredient is itself a mixed dish,
  its own `categoryBreakdown`) by that ingredient's share of the recipe's total grams,
  then rounds to whole percentages and dumps any rounding drift onto the largest share
  so it always sums to exactly 100.
- `recipeToFoodItem(recipe)` — turns a saved `Recipe` into a synthetic `FoodItem`
  (`id: 'recipe-<id>'`) for the food-catalog search, using `dominantCategory()`
  (`src/data/foodCategories.ts`) to pick the single `category` from the computed breakdown.

`src/store/foodStore.ts`'s `backfillCategoryFields()` re-derives `category`/
`categoryBreakdown` on load for old `FoodEntry` records that predate this feature (or
that are still stuck on the generic `'other'` fallback), matching them back against
`FOOD_DATABASE` by nutrition snapshot or name — but it never overwrites a category the
user (or catalog) has already set to something specific.

## The food database (`src/data/foodDatabase.ts`)

`FOOD_DATABASE` is a **manually-curated, hand-written array** — every entry has a
hand-assigned, kebab-case, human-readable string `id` (`'chicken-breast'`,
`'bread-integral'`, `'sandwich-peru-defumado'`), not an auto-generated one. IDs are
assigned once and never change — several other parts of the codebase reference them by
string. Auto-generated IDs (via the real `nanoid` npm package or the local
`src/store/nanoid.ts` shim) are only ever used for *logged* records — `FoodEntry`,
`RecipeIngredient`, `WorkoutSession`, etc. — never for catalog items.

The array is organized into **commented section headers** (`// ─── Proteins ───`,
`// ─── Dairy ───`, `// ─── Carbs & grains ───`, `// ─── Vegetables ───`,
`// ─── Fruits ───`, `// ─── Doces & sobremesas ───`, `// ─── Fats & oils ───`,
`// ─── Condimentos & molhos ───`, `// ─── Álcool ───`, etc.) — **this is where new
ingredients get added**, and is a common task for this app. When adding one: pick the
right section (or add a new one), a unique kebab-case `id`, and set `caloriesPer100g`/
`proteinPer100g`/`carbsPer100g`/`fatPer100g` per 100g (not per serving). Set `unitName`
+ `gramsPerUnit` if the food is normally counted in units (eggs, slices, whole fruit)
rather than weighed, and `isLiquid: true` if quantity should default to ml. Only give it
a `categoryBreakdown` if it's a genuinely mixed dish — plain ingredients get a single
`category` and nothing else (see pattern above).

`searchFoods(query)` / `normalize(s)` do **accent-insensitive substring search** (NFD
Unicode normalization strips diacritics before comparing, so "acucar" matches "açúcar"),
case-insensitive, capped at **8 results**. `FoodEntryForm.tsx` and `Recipes.tsx`'s
ingredient picker both call this, and `FoodEntryForm.tsx` additionally merges in
recipe-derived `FoodItem`s (via `recipeToFoodItem`) ahead of catalog results so a user's
own recipes show up first when logging food.

### Food search ranking and recent foods

`searchFoods()` ranks by `foodMatchScore(name, query)`: every meaningful query word
must appear in the name **in any order** ("peito de frango" finds "Frango (peito)";
filler words like de/da/com are ignored via `QUERY_FILLER`, but "sem" is kept), word
starts score above plain substrings, and a name starting with the query gets a bonus.
Recipes are matched the same way. `FoodEntryForm` also offers up to 3 **recent**
foods from the log (`utils/foodHistory.ts` → `recentFoodMatches`, newest copy per
distinct name, skipping names the catalog already offered) tagged "recente": picking
one with a `per100g` snapshot behaves like a catalog pick pre-filled with last time's
grams; one typed in by hand copies last time's name/calories/macros/category. This is
how foods that aren't in the hand-curated catalog become searchable.

## Zustand stores (`src/store/`)

| localStorage key | File | Owns | Notes |
|---|---|---|---|
| `fitness-food` | `foodStore.ts` | `FoodEntry[]` | v2, has a `migrate()` that runs `backfillCategoryFields` on every persisted entry |
| `fitness-workouts` | `workoutStore.ts` | `WorkoutSession[]` | v1, `migrateMuayThai` |
| `fitness-body` | `bodyStore.ts` | `BodyEntry[]` + `Profile` + `GoalTarget[]` | v2, `migrateBodyState` + `migrateBodyV2`; `profile` defaults to `{ height: 0 }` |
| `fitness-supplements` | `supplementStore.ts` | `SupplementEntry[]` | v1, `migrateSupplements` is the identity (baseline for future shape changes) |
| `fitness-goals` | `goalStore.ts` | `Goal[]` | v1, `migrateGoalDirections` |
| `fitness-recipes` | `recipeStore.ts` | `Recipe[]` | v1, `migrate()` drops any persisted item that isn't a valid `Recipe` (no `ingredients` array) |
| *(none — in memory)* | `workoutSyncStore.ts` | sync status | Ephemeral, not persisted, not in backups |
| *(none — IndexedDB)* | `utils/photoDb.ts` + `hooks/usePhotos.ts` | `BodyPhoto[]` | Not a Zustand store — see § Stack above |

Every persisted store is versioned; bump the version and extend its exported
`migrate` helper (tested in `store/migrations.test.ts`) when changing a persisted
shape. **Adding a persisted store also means adding it to the backup** — see § Backup.

All six `persist`-backed stores follow the same `create<...>()(persist(...))` shape
with `addX`/`updateX`/`deleteX` actions; none use `.filter()`/`.map()` inside the
selector itself in call sites (consistent with the project's Zustand v5 rule — compute
derived values *outside* the selector, e.g. `Settings.tsx`'s `latestWeight`).

**ID-generation inconsistency worth knowing about:** three different ID strategies
coexist. `foodStore.ts`, `workoutStore.ts`, `bodyStore.ts`, `supplementStore.ts`, and
`goalStore.ts` all import a tiny local `nanoid()` shim from `src/store/nanoid.ts`
(timestamp + random string + incrementing counter — not the real package).
`recipeStore.ts` and `pages/Recipes.tsx`, however, `import { nanoid } from 'nanoid'` —
the **real** npm package — which works today only because it's hoisted into
`node_modules` as a *transitive* dependency (pulled in by something else, pinned at
`3.3.16` per `package-lock.json`) rather than a direct one — `nanoid` is not listed in
`package.json`'s own `dependencies`. And `components/body/PhotoGallery.tsx` has yet a
*third*, separate inline `nanoidSimple()` for `BodyPhoto` ids. None of this causes bugs
today, but don't assume `nanoid` will always resolve — add it to `package.json`
directly if this ever breaks, and prefer the local `store/nanoid.ts` shim for
consistency if adding a new store.

## Notable files

| File | Purpose |
|---|---|
| `src/data/foodDatabase.ts` | The food catalog (`FOOD_DATABASE`), `searchFoods`/`normalize`, recipe↔food-item conversion — see § food database above |
| `src/data/foodCategories.ts` | `FoodCategory` labels/colors/order, `dominantCategory()`, `describeBreakdown()` |
| `src/store/foodStore.ts` | Food entries store + `backfillCategoryFields` migration logic |
| `src/components/food/FoodEntryForm.tsx` | Add/edit food modal — catalog+recipe search, unit/gram quantity toggle, live macro calc, category picker |
| `src/pages/Recipes.tsx` | Recipe CRUD *and* the recipe-builder form (inline in the page — there is no separate `RecipeForm.tsx`) |
| `src/components/food/PlateBreakdown.tsx` | Renders the day's plate-composition bar from entries' `category`/`categoryBreakdown` |
| `src/components/body/HealthMetrics.tsx` | BMI/ideal-weight/BMR/TDEE/water/waist-to-height/lean-mass/FFMI stat tiles + goal-based macro target bar |
| `src/hooks/useHealthMetrics.ts` | Assembles the `HealthMetrics` object consumed by the component above; `ready` gates on height+weight+birthYear+gender+activityLevel all being set |
| `src/utils/healthMetrics.ts` | Pure calc functions — `calcBMR` (Mifflin-St Jeor), `calcTDEE`, `calcBMI`, `calcMacroTargets`, etc. |
| `src/utils/photoDb.ts` | IndexedDB (`fitness-photos` DB) access for `BodyPhoto` — one cached connection, see § Stack above |
| `src/hooks/usePhotos.ts` | React wrapper over `photoDb.ts` — `photos`, `error`, `addPhoto`/`deletePhoto` (resolve `false` on failure) |
| `src/utils/exportImport.ts` / `src/store/backup.ts` | Full backup payload + validation / store snapshot + apply — see § Backup |
| `src/components/shared/ConfirmDialog.tsx` | Shared delete/overwrite confirmation — see § Confirming deletes |
| `src/utils/goals.ts` | Goal metadata (labels/units/horizons/allowed directions) + `evaluateGoal` scoring — see § Goals |
| `src/hooks/useGoalValues.ts` | Live current-value for every goal type in one pass, plus retroactive `baselineAt()` and the shared `resolveBaseline()` |
| `src/components/goals/GoalMiniList.tsx` | Compact goal rows for Today — same scoring as `GoalCard`, slimmer presentation |
| `src/components/goals/statusStyles.ts` | `GoalStatus` → chip/bar/text classes, shared by `GoalCard` and `GoalMiniList` |
| `src/hooks/useSupplementStats.ts` | Per-day **dose counts** + streak/adherence stats — see § Supplements below |
| `src/components/supplements/SupplementTimeline.tsx` | 30-day grid; each cell is a segmented bar (filled segments = doses that day) |
| `src/components/progress/SupplementConsistency.tsx` | 12-week adherence strips + streak/adherence stats for the Progress page |
| `src/utils/calorieEstimate.ts` | MET table + self-calibrating burn estimator — see § Estimating burned calories below |
| `src/hooks/useTrainingStats.ts` | Day/week aggregation behind every Progress training chart (rest days, streaks, per-activity burn) |
| `src/components/progress/TrainingCalendar.tsx` | 12-week day grid — activity hue per trained day, grey for rest days |
| `src/components/progress/CaloriesBurned.tsx` | Weekly burn stacked by activity |
| `src/components/workouts/CalorieEstimateHint.tsx` | The "Estimated N kcal · show calculation" panel in the workout form |
| `src/components/body/PhotoGallery.tsx` | Upload (file picker or clipboard paste)/filter/select/delete photos, launches compare mode |
| `src/components/shared/NumberInput.tsx` | Shared labeled numeric input w/ unit suffix — this app's equivalent of an "AmountInput" |
| `src/components/workouts/ActivityIcon.tsx` / `activityMeta.ts` | The icon component / the plain `ACTIVITY_LABELS`, `ACTIVITY_TYPES`, `ACTIVITY_COLORS` data (split so the `.tsx` only exports components, for Fast Refresh) |
| `src/bridge/orbitHub.ts` | `postToHub()` / `isFromHub()` — the postMessage origin boundary, see § Cross-app communication |
| `src/bridge/FitnessBridge.tsx` | Outbound-only: pushes `summary` (source `orbit-fitness`) to the hub, built from `useFitnessSummary()` |
| `src/bridge/RouteBridge.tsx` | Outbound-only: pushes `orbit:route` (source `orbit-fitness`) to the hub on navigation |
| `src/bridge/BodyProfileBridge.tsx` / `bodyProfile.ts` | Pushes `body-profile` (latest weight/body fat + height/birth year/gender) for Saúde, and answers the hub's `request-body-profile` — see § Cross-app communication |
| `src/hooks/useFitnessSummary.ts` | Computes the `FitnessSummary` payload — today's calories, calorie goal, latest weight, workouts this week |
| `src/hooks/useTheme.ts` | Sends/receives `orbit:theme` (source `orbit-fitness`) |
| `src/components/layout/Sidebar.tsx` | Nav + theme toggle + `goToOrbit()` "back to Orbit" button |
| `server/server.js` | Companion Express server — webhook intake + poll queue for Apple Health sync, see § above |
| `src/hooks/useWorkoutSync.ts` | Polls `server/` every 20s, imports pending workouts via `workoutStore.addSession()`, acks them |
| `src/utils/workoutSync.ts` | `planWorkoutImport()` — pure dedupe (server id / Apple `externalId`) deciding what to import and ack |
| `src/store/workoutSyncStore.ts` | Ephemeral (non-persisted) sync status (`idle`/`connected`/`offline`) for the Settings page panel |

## Cross-app communication

This app is embedded in `hub` over `postMessage`. Full protocol, message shapes, and
known gotchas live in the root `/Users/vpolianskyi/Projects/claude/CLAUDE.md` — read
that before adding or debugging any of this. This app consistently uses **one** source
string everywhere, unlike finance-tracker: **`source: 'orbit-fitness'`** (confirmed by
grep across `src/` — every sender uses this exact string, no exceptions).

**Origins** (`src/bridge/orbitHub.ts`): every outgoing message goes through
`postToHub()`, which targets the hub's origin (`http://localhost:5176` or
`http://127.0.0.1:5176`, overridable via `VITE_HUB_ORIGIN`), never `'*'`. When the
browser exposes `location.ancestorOrigins` it posts only if the real parent is one of
those; standalone, or framed by anything else, nothing is sent. The two
listeners (`useTheme`, `BodyProfileBridge`) drop messages failing `isFromHub(e)`;
`useTheme` also ignores any `theme` that isn't exactly `'light'` or `'dark'`.

What this app sends:
- `orbit:theme` — `src/hooks/useTheme.ts`, on local toggle (and listens for the same
  message from elsewhere, adopting it unless it's an echo of its own).
- `orbit:route` — `src/bridge/RouteBridge.tsx`, `{ source: 'orbit-fitness', type:
  'orbit:route', path: location.pathname }` on every route change (no-op standalone).
- `orbit:navigate` — `src/components/layout/Sidebar.tsx`'s `goToOrbit()`, fired by the
  "← Orbit" button shown only when embedded: `{ source: 'orbit-fitness', type:
  'orbit:navigate', path: '/' }`.
  The hub now accepts this (root CLAUDE.md § 3 — its source check was widened to a
  list that includes `'orbit-fitness'`).
- `summary` — `src/bridge/FitnessBridge.tsx`, `{ source: 'orbit-fitness', type:
  'summary', payload }` where `payload` is the `FitnessSummary` from
  `useFitnessSummary()`: `{ todayCalories, calorieGoal, latestWeight?,
  workoutsThisWeek, loaded }`. Received by `hub/src/hooks/useFitnessBridge.ts`. The hub
  keeps this app's iframe permanently mounted (root CLAUDE.md § 5), so the push keeps
  flowing while another tab is active.
- `body-profile` — `src/bridge/BodyProfileBridge.tsx`, `{ source: 'orbit-fitness', type:
  'body-profile', payload: { weightKg?, weightDate?, heightCm?, birthYear?, gender?,
  bodyFatPct? } }`, built by the pure `buildBodyProfile()` in `src/bridge/bodyProfile.ts`:
  weight (and its entry's date) from the most recent `BodyEntry` that has a weight,
  body fat from the most recent one that has body fat (can be a different day),
  height/birth year/gender from `Profile`. Unset or zero values are omitted (the default
  Profile height is `0`). Sent on mount and whenever one of those values changes — the
  effect is keyed on the serialised snapshot, so editing a waist measurement or the
  profile name doesn't re-send. The hub caches it and relays it to Saúde, which uses it
  for dose personalisation (root CLAUDE.md § 8).

What this app receives (besides `orbit:theme`):
- `request-body-profile`, `{ source: 'orbit-hub' }` — the hub's fallback when Saúde asks
  and the hub has no cached `body-profile` yet. `BodyProfileBridge` replies with a fresh
  `body-profile` built from `useBodyStore.getState()`. Ignored unless `isFromHub(e)` and
  the source is exactly `orbit-hub`; no-op standalone.

This app has no listener for `income-history` / `request-income-data` /
`salary-receipt` — those are finance-tracker ↔ investment-tracker only.

## Language (i18n)

English and Brazilian Portuguese; see the suite CLAUDE.md § Language for the shared parts (`src/i18n/lang.ts`, `LangSwitch`, the hard-coded-text test).

- Text lives in `src/i18n/dict/*.ts` (`defineDict(en, pt)`), one file per area (`food`, `workouts`, `settings`, `dates`, `layout`, `body`, `health`, `goals`, `goalsU`, `progress`, `pages`, `exp`), registered in `DICT_PARTS` in `src/i18n/index.ts`. Add a key in both languages and call `t('key', {vars})` at render time (`_one`/`_other` for counts).
- `main.tsx` calls `initLang({ source: 'orbit-fitness', … })` and renders `LangRoot`. The EN | PT switch sits next to the theme toggle in the sidebar.
- Module-level label tables (`NAV`, `TABS`, goal labels/units, activity levels, body goals, skinfold sites, photo sides) use getters (`get label() { return t(…) }`) so they follow the current language. Goal units are translated too ("sessões", "dias"), so compare goal *types*, never unit strings.
- Not translated: the food catalog and recipe names, supplement quick-pick names (they become stored names), the clinic report note, and money/number formatting.
