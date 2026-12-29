# Saúde — household medicine cabinet + medical records

## Quick start
```bash
cd server && npm run dev   # API → http://127.0.0.1:8748 (node --watch server.js)
npm run dev                # app → http://localhost:5180 (proxies /api to :8748)
npm test                   # frontend utils (vitest)
cd server && npm test      # API (vitest + supertest, temp DATA_FILE, Gemini mocked)
```

This app is one piece of the Orbit suite. See `../CLAUDE.md` for the port map and the
`postMessage` protocol. The full design (data model, wireframes, decisions) is in `PLAN.md`.
Treat it as the original design: where it disagrees with the code, the code wins.

**Household:** two people, p1 (the user, body data synced from Fitness) and p2
(entered by hand). Brazil only: leaflets mean ANVISA bulas. The UI speaks English or PT-BR, the person's
suite-wide choice (see § Language). **Accent: teal.**

## Stack
- **Frontend:** Vite + React 19 + TS + Tailwind v3 + Zustand v5 + React Router v7 + Recharts.
- **Backend:** Express (CommonJS) in `server/`, on `127.0.0.1:8748`.
- **Data ownership:** the server owns all data. The frontend's `useCabinet` store
  (`src/store/cabinetStore.ts`) is only a cache: `load()` reads `GET /api/state`, and
  `mutate()` calls the API and then refetches. SSE on `/api/events` pushes a refetch
  whenever the server changes, for example when an AI job finishes. A localStorage
  snapshot lets the app open read-only while the server is down.

## Data (server/)
- `data.json` is written atomically: a temp file, then a rename.
  - `backups/` keeps daily copies, the last 30.
  - A shrink guard refuses to drop more than half the medicines or documents at once
    (`update(fn, {force:true})` bypasses it; import uses that).
  - An unreadable file is moved aside as `.corrupt-*` and never overwritten.
- Photos live in `photos/`, documents in `documents/<id>/`. Deleted documents go to
  `documents/.trash` and are purged after 30 days.
- **All of this is personal health data and gitignored. Never commit it.**
- `server/data/symptoms.json` is the one symptom taxonomy (groups, trilingual labels,
  emoji, synonyms). The frontend imports the same file (`src/data/symptoms.ts`).

## AI (Gemini) — token budget is a hard requirement
- **Key:** `GEMINI_API_KEY` from the environment or `server/.env`, falling back to
  `../event-scout/server/.env` (override the path with `GEMINI_ENV_FALLBACK`).
  - Model: `gemini-flash-latest` (override with `GEMINI_MODEL`).
  - Settings shows where the key came from and this month's calls and tokens
    (`aiUsage` in data.json).
- **When AI runs.** Only in these cases, never on a timer or on page load:
  - a medicine is added (if `autoClassifyOnAdd` is on);
  - the user presses Retry / "Buscar informações" on one with no info;
  - the user presses "Atualizar informações", after a confirmation that shows the cost;
  - a document is uploaded (if `aiReadDocuments` is on), or someone presses "Ler com IA".
  - Adding a second box of a medicine you already have makes **no** call: the Add page
    offers "Adicionar caixa" (see `findSameMedicine`).
- **Medicine = 2 calls** (`server/ai/classify.js`):
  1. Identify, grounded with `google_search`. The answer starts with an `IDENTIFIED:` line.
  2. Structure, with a `responseSchema`. If the schema is rejected with a 400, it falls
     back to plain JSON mode.
- **Document = 1 call**, with the file sent as `inlineData`. Files over 19 MB fail with a message.
- **The dose fields must be numbers**, because doses are computed locally. The prompt
  insists on `fixedUnits`, `maxUnitsPer24h`, `maxMgPer24h` and `maxDays`, never on prose in
  `note`. The first real run put them in `note` only; keep that rule if you touch the prompt.
- **Retries and failure:** transient errors (408, 429, 5xx) are retried at most twice inside
  one attempt. After that the failure is final until the user asks again.
- **Worker** (`server/worker.js`): one job at a time, with a 3 s gap. `aiState` is
  `'queued' | 'running'`; `migrate()` turns a leftover `running` back into `queued`.
  With no key, jobs wait in `queued`.
- **What Gemini receives about people:** neutral ids (p1, p2) with weight, height, age
  and sex. No names, and no allergy or condition data (the user asked for none).
  `infoBasedOn` records the body data each text was written for.
  `profileDrift` (`src/utils/dosing.ts`) shows a nudge once weight changes by ±5 kg or the
  person enters a new age band.

### Lab PDFs are read by code, not AI (`server/labs/`)
- Upload and "re-read" try `labs/readLab.js` first:
  1. `pdfText.js` (pdfjs-dist) pulls the text layer.
  2. `parseReport.js` reads the collection date, patient (name, DN, sex), Solicitante, lab,
     and every `name value unit range` row into `doc.ai.labResults`, with `model: 'code:lab-pdf'`
     and a summary built by code.
  3. Gemini runs only when that yields under 3 results (scans, prescriptions, other layouts),
     or when the user forces it with "Ler com IA" (`POST /documents/:id/read {ai:true}`).
- Built on DASA / Santa Luzia reports:
  - pt-BR numbers: `249.000`, `14,7`.
  - Wrapped names, and the leukocyte differential as `/µL` plus a `-pct` series.
  - `(Vide Intervalo…)` tables, with the row picked by the patient's age and sex.
  - `Inferior/Superior a` bounds are inclusive.
  - Notes, `Histórico` tables and signatures are skipped.
- `catalog.js` maps names to stable `analyteKey`s, so both IGF-1 spellings make one trend line.
  Unknown tests get `x-<slug>`. **Add a regex there when a new lab names a test differently.**
- The patient's first name picks the household person, overriding the selected one. Missing
  `birthYear` and `gender` are filled from the report; existing values are never overwritten.
- The frontend uploads each PDF as its own document (one report per date); photos dropped
  together stay as pages of one document.
- Tests use `test/makePdf.js`, which builds a PDF from made-up lines. **Never commit a real
  report:** they carry name, CPF and birth date.

### Medicine status model
- `status`: `none` | `needs-review` | `verified` | `failed` (with `statusReason`).
  - A new AI result is `needs-review` until confirmed on `/remedio/:id/revisar`.
  - A failure on a medicine that already has info leaves the info in place and sets `aiError`.
- **Refresh:** a refresh of a medicine that already has info produces a `proposal`.
  The user accepts or keeps the current version on the Review page, which highlights what
  changed. `infoHistory` keeps the last 3 versions, so a refresh can be undone.

## Dosing and expiry (frontend, pure + tested)
- **Dosing:** `src/utils/dosing.ts` → `resolveDose`.
  - It picks the leaflet rule: symptom-specific first, then by age/weight band.
  - mg/kg doses are capped and rounded **down**.
  - The interval and the 24 h maximum are checked **per ingredient across every product**
    that contains it (two paracetamol brands share one limit).
  - It warns after `maxDays` consecutive days.
- **Expiry:** `src/utils/expiry.ts`.
  - A printed `YYYY-MM` is valid through the last day of that month.
  - An opened package also ends after `shelfLifeAfterOpeningDays`; whichever comes first wins.
  - The warning window is `settings.expiringWithinDays` (60 by default).
- **Notifications:** `useExpiryNotifications` sends at most one browser notification a
  day, and only when `notifications` is on.

## Personal advice (`src/advice/`, pure + tested)

The symptom page recommends rather than lists: for the active person it picks a **best option**
(with why), alternatives, **not recommended for {name}** (with reasons), **not right now** (dose
interval), and a **don't take together** box. The medicine page shows the person's fit, clashes
with recent doses and daily medicines, and every interaction with the rest of the cabinet; logging
a dose that the person should avoid asks first ("Registrar mesmo assim?").

- **Health profile** (`Person.health`: `conditions`, `allergies`, `regular`), edited per person in
  Ajustes. Condition ids live in `server/data/conditions.json` (shared with the frontend); the
  server's `cleanHealth()` refuses unknown ones. **Never sent to Gemini**: `classify.js` only gets
  age, weight, height and sex (server test "never sends the health profile to Gemini"). It goes to
  OpenAI only from the Ask page, if the person allows it (§ Ask).
- **Exams count too** (`labSignals`): the latest HbA1c ≥ 5.7 or fasting glucose ≥ 100 → diabetes,
  eGFR < 60 → kidney, ALT/AST > 2× ref → liver. Always downgraded to *caution*, never *avoid*.
- **Knowledge** (`knowledge.ts`, code, no AI): drug groups from the ATC code (prefix table, first
  match wins) or the ingredient name (English INN or Portuguese, accents ignored); group words for
  allergies ("anti-inflamatório", "corticoide"…); condition rules (group × condition → avoid/caution);
  interaction pairs (avoid / caution / space N h) and how long a dose keeps interacting
  (`ACTIVE_HOURS`: fluconazole 72 h, corticoids 24 h, NSAIDs 12 h…). Leaflet warnings fill in
  conditions no rule covers.
- **Engine** (`advice.ts`): `recommend()` wraps `matchSymptom()`; ranking is verdict, primary
  indication, a symptom-specific dose rule, verified, onset. `dontCombine` only lists *avoid* pairs.
- UI strings are `adv.*` in `advice/strings.ts`, spread into `i18n.ts`.

## Ask (`/perguntar`)

A health doubt answered by OpenAI through `ai-server` with what the app knows. Reached from the Feel
page and the sidebar (left out of the phone's bottom tabs).

- **What is sent** is `utils/askFacts.ts` `askFacts()` (tested): age and sex always; the cabinet with
  recent doses, the health profile, and the latest exam values only if the person leaves each switch
  on. They choose before the first question (`localStorage` `saude-ask-share`, per person). Never
  names, notes, doctors or documents. This is the **only** place the health profile leaves the server.
- **The answer is never trusted with safety.** `checkSuggestions()` drops medicines that are not in
  the cabinet or have expired, and runs the rest through `personFit`, `conflictsFor` and `resolveDose`
  with the full profile, shared or not. The AI never gives a dose; the medicine's page does.
- Emergencies: SAMU 192 is always on the page; `urgency: 'emergency'` shows a red banner and no
  medicines. The conversation lives in memory only and is not saved here or in `ai-server`.

## Pages (`src/App.tsx`)
| Route | Page |
|---|---|
| `/` | `Feel` — symptom grid by group (count of medicines you own per symptom), search, person switcher |
| `/sintoma/:id` | `Symptom` — "Pode tomar" / "Agora não" (interval or 24 h max reached, with the next-dose time) / "Vencido" |
| `/remedio/:id` | `MedicineDetail` — dose card for the active person, how to take it, warnings, boxes, sources, refresh/history. `?s=` focuses one symptom |
| `/remedio/:id/revisar` | `Review` — confirm AI info, accept/keep a proposal, or fill in by hand |
| `/armario` | `Cabinet` — list with filters (`?f=expiring|expired|review|archived`) and a shopping list of uncovered symptoms |
| `/adicionar` | `Add` |
| `/validade` | `Expiry` — timeline: expired / this month / next 3 months / later |
| `/exames`, `/exames/:id` | `Records`, `DocumentView` — per-person documents, lab trends (Recharts, colours from `useTheme`), ZIP export, prescribed medicines matched to the cabinet |
| `/ajustes` | `Settings` — language, people/body data, AI toggles + usage, expiry window, notifications, backup |

## Suite integration (`src/bridge/`)
- **`SaudeBridge`** posts `summary` (`SaudeSummary`, built by `src/utils/summary.ts`) and
  `orbit:attention` (`pending` = expired boxes + medicines needing review).
  - `nextExpiring` is the next box to expire even when it is outside the warning window.
    The hub tile labels it accordingly (`hub/src/utils/saude.ts` → `expiryStat`).
- **`BodyProfileListener`** sends `request-body-profile` on mount, then applies each
  `body-profile` from Fitness to every person whose `bodySource` is `'fitness'`. It
  PATCHes only the values that changed, with `fromFitness: true`.
- `RouteBridge`, `useTheme` (`orbit-saude`) and the `goToOrbit` sidebar button follow the
  suite pattern.
- The hub never calls the Saúde server.

## Backup
`GET /api/export` returns a zip with `data.json`, photos and documents (format
`saude-backup`). `POST /api/import` (`{base64}`) replaces everything; Settings asks for
confirmation first. The zip is untrusted: `checkImported()` refuses ids and file names that could
point outside `photos/` and `documents/`, and `inside()` checks every path again when it is used.

## Gotchas
- Express 4 doesn't forward errors from async handlers to the error handler. Wrap async routes in `wrap()`.
- Zustand v5: no `.filter()` or `.map()` inside selectors. Select raw state and derive it with `useMemo`.
- Lint (`react-refresh/only-export-components`): `.tsx` files export components only.
  Class strings live in `components/shared/styles.ts`, helpers in `uiHelpers.ts`, `boxDraft.ts`
  and `records/docMeta.ts`.
- Saúde is not medical advice. Every dose screen says the figures come from the bula and
  don't replace a doctor or pharmacist.

## Language (i18n)
- The UI is English or Brazilian Portuguese, the person's own choice for the whole suite:
  `src/i18n/lang.ts` (shared, identical in every app) reads it from sync-server's `/__sync/me`,
  follows the hub's `orbit:lang` message, and `<LangSwitch />` (sidebar footer, phone top bar,
  Settings) changes it. `main.tsx` calls `initLang({ source: 'orbit-saude', … })` and renders
  `LangRoot` (in `App.tsx`), which keys the app by language: the whole tree re-mounts on a switch.
- Strings live in `src/i18n/dict/<area>.ts`, English and Portuguese side by side
  (`defineDict(en, pt)`), keys `'<area>.<name>'`, registered in `DICT_PARTS` in `src/i18n/index.ts`.
  To add one: add the key to both objects, then `t('area.name', vars)` while rendering (never at
  module load). Plurals: `key_one` / `key_other` + `{ count }`.
- `useT()` (`src/i18n/index.ts`) gives `{ t, tl, lang, locale }`. `tl(text)` picks the UI
  language from text Gemini wrote (`LocalizedText`, stored as `{pt, uk, en}`; the Ukrainian copy
  is kept in the data but no longer shown). Medicine info, symptom labels from
  `server/data/symptoms.json` and other stored text are data: never put them in a dictionary.
- Dates: `formatDay()` (`utils/dates.ts`) and `locale()` for every displayed date; numbers keep
  their formatting. Known English server errors are mapped to the UI language in
  `errorText()` (`store/toastStore.ts`); others (and Gemini's `aiError`) show as they came.
- The server's old `settings.lang` (pt/uk/en) is no longer read by the frontend.
- `src/i18n/i18n.test.ts` fails on any hard-coded UI text; same-in-both-languages text goes in
  `src/i18n/allowlist.ts`.
