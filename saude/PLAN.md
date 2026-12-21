# Saúde — design plan

Status: **plan, nothing built yet** (2026-12-15). Seventh app of the Orbit suite.

A home medicine cabinet that answers one question fast: **"I have X — what do I have
at home for it, how much do I take, and when?"** You register what's in the drawer,
Gemini classifies and describes each medicine (in Portuguese, Ukrainian and English),
the app works out your dose from your body data in fitness-tracker, and it warns you
before anything expires. It is also the household's **medical archive**: exam results,
prescriptions and other medical papers for you and your wife, in one place (§2.10).

> Name: **Saúde** (decided 2026-12-15). Dir `saude/` (ASCII), source string
> `orbit-saude`, `AppId` `saude`, ports 5180 (app) / 8748 (server).

---

## 1. Goals and non-goals

**Goals**

1. Register every medicine at home in under 20 seconds (name + expiry is enough).
2. Classify it automatically: active ingredients, what it treats, how to take it —
   trilingual, reviewed by you once, then trusted.
3. Symptom-first lookup: pick "Headache" → see only what you own that helps,
   best option first, with *your* dose and timing.
4. Never take something expired or double up on the same active ingredient by accident.
5. Expiry alerts in the app, in the hub, and as a system notification.
6. Looks and feels like the rest of Orbit (dark mode first-class), but calmer —
   it's used when you feel bad, so big targets, few words, no clutter.

**Non-goals**

- Not a doctor. It shows what the package leaflet (bula / інструкція) says, personalised
  to your body profile (weight, height, age from Fitness) and your dose log. No diagnosis, no
  "you should take", no prescription advice. Every info screen carries a short
  "based on the leaflet — check it / ask a pharmacist" footer.
- Supplements (creatine, protein, vitamins as nutrition) stay in fitness-tracker.
  The boundary: if it has a leaflet and treats a symptom, it lives here.

---

## 2. Feature list

### 2.1 Cabinet (inventory)
- **Medicine** = the product (e.g. *Tylenol 750 mg, comprimido*).
  **Package** = a physical box you own of it, with its own expiry, quantity left and
  location. Two boxes bought months apart → one medicine, two packages, two expiries.
- Fields you enter: name (free text, autocomplete from your own cabinet), expiry
  (month/year picker — boxes print `VAL 08/2027`), quantity (optional), location
  (Bathroom / Kitchen / Travel bag / Car / custom), opened date (optional).
- Optional photo of the box and of the leaflet → used for classification (vision) and
  shown on the detail page.
- Filters: All · Expiring soon · Expired · Awaiting review · by location · by symptom group.
- "Used up" and "Discarded" actions (soft-archive, kept for history and re-buy list).
- **Shopping list**: medicines you rely on for a symptom where you have no valid
  package left ("You have nothing for fever that isn't expired").

### 2.2 Classification (Gemini)
- On save, the medicine is `pending` → the server queues it → Gemini returns a
  structured profile (see §4 `MedicineInfo`) → status `needs-review`.
- **Gemini is called only when it has to be** (Google tokens are not free):
  1. when a medicine is **added**, and
  2. when a medicine's **info is empty** (e.g. an old item, or a previous attempt failed
     and you press Retry),
  3. and when **you press "Refresh info"** — nothing else ever triggers a call.
  Opening, viewing, searching, switching language, editing packages, logging a dose,
  changing your weight, reloading the app or restarting the server never call Gemini:
  everything shown is read from the stored profile. Full rules in §3 "Token budget".
- **Review screen**: you see what Gemini extracted (ingredients, symptoms, dosing,
  food/timing, warnings) next to the box photo, edit anything, press **Confirm** →
  `verified`. Unverified info is usable but shown with an amber "not yet checked" chip.
- **"Refresh info" button** on the medicine detail page (and in its ⋯ menu in the
  Cabinet), available at any time. It sends this one medicine to Gemini again — useful
  after adding a leaflet photo, fixing the name, or if the info looks wrong. Flow:
  1. A small confirm sheet: "Ask Gemini again about *Tylenol 750*? Uses about 2 AI
     calls." — plus, if the current info is `verified`, "Your checked version stays
     until you confirm the new one."
  2. The card shows "Refreshing…"; the current info stays usable meanwhile.
  3. The result comes back as a **proposal**, not an overwrite: the review screen shows
     what changed (new symptoms, different dose, new warnings highlighted) and you
     **Accept** or **Keep current**. The previous version is kept (`infoHistory`, last
     3) so a bad refresh can be undone.
  The button is disabled while a call for that medicine is already running, so a
  double-click can't send it twice.
- If Gemini can't identify it confidently, status `failed` with the reason and a
  "Add a photo of the box" prompt instead of a guess.
- The cabinet still works fully without classification — you can fill the profile by hand.

### 2.3 Symptom finder (the home screen)
- "How are you feeling?" grid of symptom tiles grouped by area (taxonomy in §5),
  plus a search box that matches any of the three languages, brand names and
  ingredients ("dor de cabeça", "головний біль", "headache", "paracetamol").
- Symptom → **result list** of medicines you own that treat it, ranked:
  1. valid & in stock & safe to take now,
  2. valid but blocked right now (interval not passed / max daily dose reached),
  3. expired (greyed, at the bottom: "you have it, but it expired 03/2026").
  Within a group: first-line for that symptom first (`role: primary` > `secondary` > `adjunct`).
- Each row: name, ingredient + strength, the one-line "for this symptom" note, chips:
  `with food` / `empty stomach`, `causes drowsiness`, `Rx`, `expires in 2 mo`.

### 2.4 Medicine detail (in a symptom's context)
- Header: name, form icon, ingredient, verified chip, expiry of the best package.
- **"For headache"** block — what it does for *this* symptom, in your UI language.
- **Your dose** card, computed (§6): "1 tablet (750 mg)", "every 6–8 h", "max 4 tablets
  / 24 h", plus "Last taken 3 h 10 min ago — next possible at 16:40" from the dose log.
- **When & how**: time-of-day chips (morning / any / bedtime), food (with / without /
  doesn't matter), "with a full glass of water", "don't lie down for 30 min", etc.
- Warnings: contraindications, interactions **with other things in your cabinet**
  (e.g. "contains dipyrone — same as Dorflex"), alcohol, driving, pregnancy.
- Other symptoms it covers, packages (expiry, location, quantity), photos.
- **"I took it"** button → dose log (one tap, amount pre-filled with your dose).

### 2.5 Dose log & safety
- Log of what you took and when (`DoseLog`). Powers:
  - "next dose possible at…" and blocking a second dose too early;
  - **per-ingredient** 24 h total across products (paracetamol in Tylenol *and* in a
    flu sachet counts together) against the max daily dose;
  - a simple history ("ibuprofen 4× this month").
- No allergy / health-condition tracking: not needed (decided 2026-12-15). The only
  personal data is the body profile synced from fitness-tracker (§7.1).

### 2.6 Expiry & notifications
- Package states: `ok` · `expiring` (≤ N days, default 60) · `expired`.
  Printed `MM/YYYY` means valid **through the last day of that month**.
  Opened liquids/drops/creams: `expiresOn = min(printed, openedAt + shelfLifeAfterOpening)`
  (Gemini fills `shelfLifeAfterOpeningDays` where the leaflet states one — e.g. eye drops 28 days).
- Surfaces:
  1. In-app banner on the home screen + an "Expiry" page (timeline: expired → this
     month → next 3 months).
  2. Hub: attention badge on the nav item (`orbit:attention`, count = expired +
     awaiting review) and a dashboard card.
  3. System notification (Web Notifications API) once a day at most, fired from the
     always-mounted iframe while the hub is open; also on the first open of the day.
  4. Optional later: server endpoint `/api/expiring` for an iOS Shortcut, the same way
     fitness-tracker's sync works, if you want phone notifications.

### 2.7 Languages
- UI language switch: PT-BR · UK · EN (**default PT-BR**, remembered). Every content
  string Gemini produces is stored in all three (`LocalizedText`), so switching is
  instant and offline. Search always matches all three.

### 2.8 Household: you and your wife
- Two **people**, one shared cabinet (the medicines and boxes are shared; doses are
  personal). Each person has a name, colour/avatar and body profile.
  - **You**: body profile synced from fitness-tracker (§7.1).
  - **Your wife**: body profile typed in once in Settings (weight, height, birth year;
    gender female) — fitness-tracker only has your data. A "Weight updated 3 months
    ago — still right?" nudge keeps it fresh.
- **Person switcher** at the top of the Feel screen: "For: [Vadym] [Wife]" (remembers
  the last choice). Everything below — ranking, "your dose", "next possible at…",
  the 24 h ingredient totals — is for the selected person.
- **Dose log is per person**: your paracetamol doesn't block hers.
- The "I took it" button asks nothing extra — it logs for the selected person.
- Leaflet warnings that only matter for women (pregnancy, breastfeeding) are shown
  prominently on her view and collapsed on yours. No pregnancy tracking.

### 2.9 Backup
- Versioned export/import like every other app, as a **.zip** (the JSON plus every photo
  and document file — the JSON alone would lose the papers). The server also keeps
  rolling copies of its data file (see §3); document files are append-only on disk,
  so a bad data file never deletes a paper.

### 2.10 Medical records (Exames & documentos)
Everything medical on paper, per person, searchable — so you never dig through e-mail
or WhatsApp for "that blood test from March".

**What you can store**
| Type | Examples |
|---|---|
| `lab` — exam result | blood count (hemograma), cholesterol, glucose, vitamin D, TSH, urine |
| `imaging` — imaging report | ultrasound, X-ray, MRI, CT (report PDF; images optional) |
| `prescription` — receita | doctor's prescription, incl. *receita controlada* |
| `report` — consultation | consultation notes, medical certificate (atestado), referral (encaminhamento) |
| `vaccine` | vaccination card / certificates |
| `other` | insurance authorisations, invoices for reimbursement, anything else |

**Adding** — drag-and-drop or pick files: PDFs and photos (phone camera photos of
paper are fine; several photos = one multi-page document). Required: **person** and
**file**. Everything else (type, date, lab/clinic, doctor, title) is filled by Gemini
and editable — or typed by hand with AI off.

**Gemini on documents** (same token rules as medicines — §3 "Token budget"):
- **Once, on upload** (setting "Read documents with AI", default on), plus a
  **"Refresh info"** button per document. Never on view, search or language switch.
- One call (no Google Search needed — the content is in the file; the PDF/photos are
  sent as `inlineData`, ≤ 20 MB, larger PDFs via the Gemini Files API) with a
  `responseSchema`, returning:
  - type, date of the exam/visit, lab/clinic, doctor, a short title
    ("Hemograma completo — Lab Fleury");
  - a trilingual **summary** of what the paper says;
  - for `lab`: every **result value** — analyte (normalised name + LOINC-like key),
    value, unit, reference range as printed, and flag `low | normal | high` *only from
    the printed range*;
  - for `prescription`: the prescribed medicines (name, dose, frequency, duration),
    matched to your cabinet where they exist ("Amoxicilina 500 — you have 1 box").
- Body profile is **not** sent for documents (not needed to read a paper).
- Same tone rule as medicines: it reports what the paper says and what is outside the
  printed range; it does not diagnose. "3 values outside the reference range — talk to
  your doctor" is as far as it goes.

**Using them**
- **Records page** per person: timeline (newest first), filter by type/year, full-text
  search over titles, summaries and extracted values (PT/UK/EN).
- **Document view**: the PDF/photos (zoomable) next to the extracted info; out-of-range
  values highlighted.
- **Lab trends**: every extracted value with the same analyte key across documents
  becomes a small chart — "Cholesterol LDL: 142 → 128 → 115 mg/dL" with the reference
  band shaded. Tap a point → opens the source document. (Recharts, themed via
  `useTheme`, like every other chart in the suite.)
- **Prescriptions ↔ cabinet**: a prescription can create the medicines it lists (each
  goes through normal medicine classification — only for ones you don't have yet), and
  a medicine's detail page links back to "Prescribed by Dr. … on 03/2026".
- **Share**: download the original file or a ZIP of selected documents to send to a
  doctor. (Files never leave the machine otherwise.)
- Optional **follow-up date** on a document ("repeat in 6 months") → shows on the
  Records page and in the hub as "Exam due: vitamin D (June)".

**Storage & privacy**: files live under `server/documents/<personId>/<docId>/`
(gitignored, outside `data.json`), served only to `:5180`/`:5176` on `127.0.0.1`.
Deleting a document moves it to `server/documents/.trash/` for 30 days.

---

## 3. Architecture

```
┌──────────────────────── hub :5176 ────────────────────────┐
│ nav + dashboard card + attention badge                    │
│ relay: fitness body-profile ──► saude                     │
└───────▲─────────────────────────────▲─────────────────────┘
        │ postMessage                 │ postMessage
┌───────┴──────────┐        ┌─────────┴────────────────────┐
│ fitness :5178    │        │ saude :5180                   │
│ pushes body-     │        │ Vite + React 19 + TS +        │
│ profile (new)    │        │ Tailwind v3 + Zustand +       │
└──────────────────┘        │ React Router                  │
                            └─────────┬─────────────────────┘
                                      │ HTTP (CORS :5180/:5176)
                            ┌─────────▼─────────────────────┐
                            │ saude/server :8748            │
                            │ Express, 127.0.0.1 only        │
                            │ data.json + backups/           │
                            │ classification queue ──► Gemini│
                            │ API (same key as event-scout)  │
                            └───────────────────────────────┘
```

**Why a server (unlike finance/goals/fitness):**
1. Classification calls the Gemini API; the key must not live in browser code.
2. A queue that survives tab closes is what "wait for classification" needs.
3. Health data is worth more protection than localStorage gave finance on 2026-10-13:
   a file on disk with atomic writes (`write tmp → rename`) and the last 30 daily
   copies in `server/backups/`. `data.json`, `backups/`, `.env` are gitignored.

Same shape as event-scout: Express exports `app`, listens only when run directly,
honours `DATA_FILE`, binds `127.0.0.1`, CORS only from `:5180` and `:5176`.

**Frontend state**: a Zustand store as a cache of the server (`load()` on mount,
optimistic mutations, re-fetch on failure). A tiny `localStorage` mirror of the last
good snapshot lets the symptom finder open read-only if the server is down
("Server offline — showing last known cabinet").

**Classification worker** (in the server process):
- Queue = medicines with `status: 'pending'` (new or empty info) plus explicit refresh
  requests. One at a time.
- **Key**: the same Google key event-scout already uses. Resolution order:
  `GEMINI_API_KEY` in `saude/server/.env` → `GEMINI_API_KEY` read from
  `event-scout/server/.env` (path configurable, `GEMINI_ENV_FALLBACK`). The key is never
  copied into this app's data file or the browser, and never into git. No key found →
  the queue just waits (`pending`) and Settings shows "Gemini key not found".
- **Client**: plain `fetch` to `generativelanguage.googleapis.com/v1beta`, header
  `x-goog-api-key`, no SDK — copy the shape of `event-scout/server/ai/geminiClient.js`
  (timeouts, retry, defensive text parsing). The suite shares no code, so it's a copy.
- **Model**: `gemini-flash-latest` by default (the `-latest` alias, because pinned
  snapshots get retired for new keys — event-scout hit exactly that 404), overridable
  with `GEMINI_MODEL` (e.g. a Pro alias for higher accuracy; a cabinet is ~50 items, so
  cost is negligible either way).
- **Two calls per medicine**, because the Gemini API can't combine Google Search
  grounding with a forced JSON schema (the reason event-scout parses its search
  results by hand):
  1. **Identify** — grounded with the `google_search` tool: name as typed, any
     ingredients you entered, box/leaflet photos as `inlineData` (vision). The market
     is fixed to **Brazil**: the prompt says the product is sold in Brazil (brands like
     *Dorflex*, *Neosaldina*, *Buscopan*), and asks for the official ANVISA leaflet
     (bula) facts as plain text, keeping the grounding source URLs.
  2. **Structure** — no tools, `responseMimeType: application/json` +
     `responseSchema` = the `MedicineInfo` schema, input = the step-1 text + the
     symptom id list (§5). Output validated server-side (zod); invalid → one retry of
     **step 2 only** (step 1's text is reused, not searched again), then `failed`.
  The source URLs from step 1 are saved on the medicine and shown on the review screen
  ("Sources: consultas.anvisa.gov.br/…"), so you can check what the info was based on.
- **Sent with every call: both body profiles** — yours from fitness-tracker and your
  wife's from Settings: weight, height, age (from birth year), gender, body-fat % if
  logged, under neutral ids (`p1`, `p2`, no names). Gemini uses them to pick the right
  dosing band and returns a short **per-person** "for you" part (`forPerson[p1|p2]`):
  how useful this medicine is for that person, their dose in units ("1 tablet / 750 mg
  for 82 kg"), and anything that depends on size, age or sex. **Both people in one
  call** — adding a second person costs a few hundred output tokens, not a second call.
  Nothing else personal is sent (no dose log, no names).
- The profiles used are stored on the medicine (`infoBasedOn`), so the detail page can
  say "Info based on 82 kg · 181 cm · 34 y (12 Dec)".
- Manual fallback: if Gemini fails or you prefer, fill the profile by hand, or let a
  Claude Code skill (`/classify-medicines`) read `GET /api/queue` and write results with
  `PUT /api/medicines/:id/info`. Same schema, same review step.
- Rate limits: one medicine at a time with a few seconds between calls, so a bulk
  import of 40 boxes doesn't hit the free-tier per-minute limit; a 429 backs off and
  retries instead of failing the item.

**Token budget — rules the worker enforces**

| Situation | Gemini calls |
|---|---|
| Add a medicine | 2 (identify + structure) |
| Add a medicine whose name/ingredients match one already classified (e.g. a second box of Tylenol 750 → it's a new *package*, not a new medicine) | 0 — the add form offers "You already have this — add a box?" |
| Info empty (never classified / failed) | 2, only after you press Retry — failed items are **not** retried automatically after the first attempt |
| "Refresh info" | 2 |
| Upload a document (AI reading on) | 1 |
| "Refresh info" on a document | 1 |
| Anything else (view, search, language switch, dose log, weight change from fitness, lab trends, restart) | 0 |

- **No automatic loops**: transient errors (timeout, 5xx, 429) get at most 2 backoff
  retries inside one attempt; after that the item is `failed` and waits for you.
  The worker never re-queues on startup anything that isn't `pending`.
- **Trilingual in one response**: PT/UK/EN are produced in the same structure call, so
  languages never cost extra calls and switching language is free.
- **Weight changes don't trigger calls**: when fitness reports a new weight, nothing is
  re-sent. Numeric doses are still recalculated live by the app from the rules Gemini
  returned (§6), so they stay right. Only if your body profile drifted meaningfully from
  `infoBasedOn` for either person (weight ±5 kg, or a new age band) does the medicine show a quiet hint
  "Info was written for 82 kg — you're 76 kg now · Refresh info". You decide.
- **Small prompts**: photos are downscaled to ≤1024 px JPEG before sending; the symptom
  list is sent as ids + English labels only; step 2 gets step 1's extracted text, not
  raw search pages.
- **Usage counter**: each call's `usageMetadata` (input/output tokens) is stored in a
  tiny `aiUsage` log; Settings shows "AI calls this month: 14 · ~38k tokens", and each
  medicine shows when it was last classified.
- **Kill switch**: Settings → "Automatic classification on add" (default on). Off =
  new medicines stay `pending` until you press "Get info".

**API (server)**

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/state` | full snapshot (medicines, packages, doseLog, profile, settings) |
| POST | `/api/medicines` | create (status `pending`, enqueued) |
| PATCH | `/api/medicines/:id` | edit fields / confirm review (`verified`) |
| POST | `/api/medicines/:id/classify` | "Get info" / "Retry" / "Refresh info" — queues one call; 409 if one is already running for it |
| POST | `/api/medicines/:id/proposal/accept` · `/reject` | apply or drop a refresh result |
| PUT | `/api/medicines/:id/info` | write a profile (manual / Claude Code fallback) |
| PUT | `/api/people/:id` | body profile: yours from fitness (via the frontend), your wife's typed in |
| POST/PATCH/DELETE | `/api/packages[/:id]` | packages |
| POST/DELETE | `/api/doses[/:id]` | dose log |
| POST | `/api/photos` | upload (stored as files under `server/photos/`, gitignored) |
| GET/POST/PATCH/DELETE | `/api/documents[/:id]` | medical records: multipart upload, metadata edit, soft delete |
| GET | `/api/documents/:id/files/:n` | stream an original file |
| POST | `/api/documents/:id/read` | "Refresh info" — one Gemini call; 409 if running |
| GET | `/api/documents/export?ids=…` | ZIP of selected documents for sharing |
| GET | `/api/queue` | pending items |
| GET | `/api/export`, POST `/api/import` | backup |
| GET | `/api/events` (SSE) | push status changes (pending → needs-review) so the UI updates live |

---

## 4. Data model

```ts
type Lang = 'pt' | 'uk' | 'en';
type LocalizedText = Record<Lang, string>;

type SymptomId = string;            // 'headache', 'fever', … (taxonomy §5)
type DosageForm = 'tablet' | 'capsule' | 'effervescent' | 'syrup' | 'drops'
  | 'oral-solution' | 'sachet' | 'cream' | 'ointment' | 'gel' | 'spray'
  | 'nasal-spray' | 'eye-drops' | 'ear-drops' | 'suppository' | 'lozenge'
  | 'patch' | 'inhaler' | 'other';

interface Medicine {
  id: string;
  name: string;                     // as you typed it: "Tylenol 750"
  form?: DosageForm;
  photoIds: string[];
  status: 'pending' | 'classifying' | 'needs-review' | 'verified' | 'failed';
  statusReason?: string;            // for 'failed'
  proposal?: MedicineInfo;          // a refresh result waiting for Accept / Keep current
  infoHistory?: { info: MedicineInfo; replacedAt: string }[];  // last 3, for undo
  info?: MedicineInfo;              // filled by Gemini or by hand
  infoBasedOn?: Record<PersonId, BodySnapshot>;  // the profiles sent when info was generated
  infoSource?: 'gemini' | 'manual';
  infoModel?: string;               // e.g. 'gemini-flash-latest'
  infoSources?: { title: string; url: string }[];  // grounding sources from the identify call
  classifiedAt?: string;            // ISO
  verifiedAt?: string;
  createdAt: string;
  archived?: 'used-up' | 'discarded';
}

interface MedicineInfo {
  displayName: LocalizedText;       // normalised: "Tylenol 750 mg (paracetamol)"
  summary: LocalizedText;           // one sentence: what it is
  ingredients: { name: string; inn: string; amount: number; unit: 'mg' | 'mcg' | 'g' | 'ml' | 'IU' | '%'; per: 'unit' | 'ml' | 'g' }[];
  atcCode?: string;                 // WHO ATC, e.g. N02BE01 — stable classification key
  drugClass: LocalizedText;         // "Analgesic / antipyretic"
  prescription: 'otc' | 'rx' | 'controlled';
  form: DosageForm;
  unitLabel: LocalizedText;         // "tablet" / "comprimido" / "таблетка"
  indications: Indication[];        // one per symptom it treats
  dosing: DosingRule[];             // general rules; indications may override
  administration: {
    food: 'with' | 'without' | 'either';
    timeOfDay: 'morning' | 'evening' | 'bedtime' | 'any';
    notes: LocalizedText[];         // "Dissolve in water", "Don't crush"
  };
  onsetMinutes?: number;            // "starts working in ~30 min"
  durationHours?: number;
  contraindications: LocalizedText[];
  warnings: { kind: 'alcohol' | 'driving' | 'drowsiness' | 'pregnancy' | 'stomach' | 'liver' | 'kidney' | 'other'; text: LocalizedText }[];
  interactsWith: { inn?: string; atcPrefix?: string; severity: 'avoid' | 'caution'; text: LocalizedText }[];
  shelfLifeAfterOpeningDays?: number;
  storage?: LocalizedText;
  confidence: 'high' | 'medium' | 'low';
  forPerson: Record<PersonId, {     // personal part, one entry per household member
    usefulness: LocalizedText;      // how useful it is for this person
    doseText: LocalizedText;        // "1 tablet (750 mg)"
    notes: LocalizedText[];         // size/age/sex-specific remarks
  }>;
}

interface Indication {
  symptomId: SymptomId;
  role: 'primary' | 'secondary' | 'adjunct';   // ranking in the symptom finder
  howItHelps: LocalizedText;                   // "For headache: blocks pain signalling…"
  dosingOverride?: DosingRule[];               // e.g. migraine dose differs
}

interface DosingRule {
  population: 'adult' | 'child' | 'elderly';
  minAgeYears?: number; maxAgeYears?: number;
  minWeightKg?: number; maxWeightKg?: number;
  // exactly one of:
  fixedUnits?: number;                         // "1 tablet"
  mgPerKg?: { ingredientInn: string; mgPerKg: number; maxSingleMg: number };
  intervalHours: { min: number; max?: number };  // every 6–8 h
  maxUnitsPer24h?: number;
  maxMgPer24h?: { ingredientInn: string; mg: number };
  maxDays?: number;                            // "don't use more than 3 days without a doctor"
  note?: LocalizedText;
}

interface Package {
  id: string;
  medicineId: string;
  expiresOn: string;                // 'YYYY-MM' (printed) or 'YYYY-MM-DD'
  openedAt?: string;                // 'YYYY-MM-DD'
  quantity?: number;                // units left, optional
  location?: string;
  addedAt: string;
  archived?: 'used-up' | 'discarded';
}

interface DoseLog {
  id: string;
  personId: PersonId;
  medicineId: string;
  takenAt: string;                  // ISO with offset
  units: number;
  symptomId?: SymptomId;
  note?: string;
}

type DocumentType = 'lab' | 'imaging' | 'prescription' | 'report' | 'vaccine' | 'other';

interface MedicalDocument {
  id: string;
  personId: PersonId;
  files: { name: string; mime: string; size: number; storedAs: string }[];  // pages in order
  type: DocumentType;
  date?: string;                    // YYYY-MM-DD of the exam/visit (not upload date)
  title?: string;
  provider?: string;                // lab / clinic / hospital
  doctor?: string;
  tags: string[];
  followUpOn?: string;              // YYYY-MM-DD, optional reminder
  status: 'pending' | 'reading' | 'ready' | 'failed' | 'manual';
  ai?: {
    summary: LocalizedText;
    labResults?: LabResult[];
    prescribed?: { name: string; dose?: string; frequency?: string; durationDays?: number; medicineId?: string }[];
    model: string; readAt: string;
  };
  uploadedAt: string;
  deletedAt?: string;               // soft delete → .trash for 30 days
}

interface LabResult {
  analyteKey: string;               // normalised: 'ldl-cholesterol', 'hemoglobin', 'vitamin-d-25oh'
  label: LocalizedText;             // "Colesterol LDL"
  value: number | string;           // string for qualitative ("negativo")
  unit?: string;
  refRange?: string;                // as printed: "< 130 mg/dL"
  refLow?: number; refHigh?: number;
  flag?: 'low' | 'normal' | 'high'; // only from the printed range
}

interface BodySnapshot {            // synced from fitness-tracker, sent to Gemini
  weightKg?: number; weightDate?: string;
  heightCm?: number; birthYear?: number; gender?: 'male' | 'female';
  bodyFatPct?: number;
}

type PersonId = string;            // 'p1' (you), 'p2' (wife)

interface Person extends BodySnapshot {
  id: PersonId;
  name: string;                     // shown in the UI only, never sent to Gemini
  color: string;                    // avatar/chip colour
  bodySource: 'fitness' | 'manual'; // you = fitness, wife = manual
  bodySyncedAt?: string;
}

interface Settings {
  lang: Lang;                       // default 'pt'
  activePersonId: PersonId;         // last selected on the Feel screen
  expiringWithinDays: number;       // default 60
  autoClassifyOnAdd: boolean;       // default true; false = wait for "Get info"
  notifications: boolean;
  lastNotifiedOn?: string;
}

interface CabinetData {             // = server data.json
  version: 1;
  medicines: Medicine[]; packages: Package[]; doseLog: DoseLog[];
  people: Person[]; settings: Settings;   // exactly 2 today; the model allows more
  customSymptoms: Symptom[];
  documents: MedicalDocument[];
  aiUsage: { at: string; medicineId?: string; documentId?: string; step: 'identify' | 'structure' | 'read-document'; inputTokens: number; outputTokens: number; ok: boolean }[];
}
```

Notes:
- `inn` (international nonproprietary name: `paracetamol`, `ibuprofen`, `dipyrone`) is
  the join key for duplicate-ingredient checks, so brand names never matter.
- ATC codes give a stable drug-class grouping (`M01A` = NSAIDs) for filters and for
  "you already have 2 painkillers of this kind" hints.
- `expiresOn` is a string, never a `Date`, compared with date-fns in `America/Sao_Paulo`
  (same TZ convention as the test suite).

---

## 5. Symptom taxonomy

Static, versioned seed in `src/data/symptoms.ts` (trilingual labels, icon, group,
synonyms for search); you can add custom ones. Gemini may only map medicines to ids in
this list (the list is part of its prompt), so classification can't invent categories.

| Group | Symptoms |
|---|---|
| **Pain** | headache, migraine, toothache, back pain, muscle pain, joint pain, menstrual cramps, sore throat, ear pain, abdominal cramps, post-workout soreness |
| **Fever & flu** | fever, cold/flu symptoms, chills, body aches |
| **Respiratory** | dry cough, wet cough, nasal congestion, runny nose, sinus pressure |
| **Allergy** | sneezing/hay fever, itchy eyes, hives, insect bite reaction |
| **Digestive** | heartburn/reflux, nausea/vomiting, diarrhea, constipation, bloating/gas, indigestion, motion sickness, hangover |
| **Skin & wounds** | cuts/scrapes (antiseptic), burns, rash/itching, bruises, fungal infection, cold sore |
| **Eyes & ears** | dry/irritated eyes, conjunctivitis, ear wax |
| **Sleep & mind** | insomnia, stress/anxiety (OTC only), jet lag |
| **Other** | muscle spasm, dehydration (oral rehydration), sprain/strain |

```ts
interface Symptom {
  id: SymptomId; group: string; icon: string;  // lucide icon name
  label: LocalizedText; synonyms: Record<Lang, string[]>;
}
```

---

## 6. Dose personalisation

Pure, unit-tested function in `src/utils/dosing.ts`:

```ts
resolveDose(info, symptomId, person, doseLog /* that person's */, now) → {
  units: number, mg: Record<inn, number>,   // "1½ tablets = 750 mg"
  intervalHours, maxUnitsPer24h,
  nextAllowedAt?: Date,                     // from the last dose of ANY product sharing an ingredient
  takenLast24h: Record<inn, number>,        // mg so far, per ingredient
  blocked?: 'interval' | 'daily-max' | 'expired' | 'max-days',
  ruleUsed: DosingRule, explanation: LocalizedText,
}
```

1. Pick the rule set: indication override → general; then the population band that
   matches age (from `birthYear`) and weight.
2. `fixedUnits` → done. `mgPerKg` → `weightKg × mgPerKg`, capped at `maxSingleMg`,
   rounded **down** to what the form allows (tablet halves if scored, 0.5 ml for
   syrups) — never rounded up.
3. Check the dose log per ingredient for interval and 24 h max.
4. No weight known and the rule needs it → show the leaflet's text instead of a
   number, with "add your weight in Fitness to calculate".

Gemini's personalised text ("for you: 1 tablet") is generated once from your body
profile; the numbers on screen always come from `resolveDose` with your *current*
weight, so a weight change is reflected immediately without a new AI call. If the two
ever disagree, the computed number wins and the text gets the "Refresh info" hint.

For most adult OTC medicines weight changes nothing (fixed doses), and that's correct.
Weight and height matter for weight-banded rules and the dose-per-kg cap. BMI isn't
used for dosing; it's not shown.

---

## 7. Integration with the Orbit suite

### 7.1 New message: fitness → medicine body profile
fitness-tracker's current `summary` carries `latestWeight` but not height or birth
year, and it's built for the dashboard. Add a dedicated pair, copying the
`income-history` / `request-income-data` pattern (§4 of the root CLAUDE.md):

- **`type: 'body-profile'`**, `source: 'orbit-fitness'`,
  `payload: BodySnapshot` = `{ weightKg?, weightDate?, heightCm?, birthYear?, gender?, bodyFatPct? }`
  — latest `BodyEntry.weight` / `bodyFat` and `Profile.height` / `birthYear` / `gender`.
  Sent by a new `fitness-tracker/src/bridge/BodyProfileBridge.tsx` when the latest
  `BodyEntry.weight` or `Profile` changes, and in reply to a request.
- **`type: 'request-body-profile'`**, `source: 'orbit-saude'`, sent on mount.
  Hub replies from its cache, else forwards `{source:'orbit-hub', type:'request-body-profile'}`
  to fitness.
- Hub: `routeMessage()` gains two branches + `RelayCache.bodyProfile` + tests in
  `relay.test.ts`.
- Medicine: `src/bridge/BodyProfileListener.tsx` receives it and `PUT /api/people/p1`s it to
  the medicine server (which owns the data and needs it for Gemini calls), with
  `bodySource: 'fitness'`. Only changed values are written. Standalone (not embedded)
  the server keeps the last synced copy; Settings shows "Synced from Fitness · 12 Dec"
  and you can switch to manual entry.
- Your wife's profile (`p2`) is always manual — this message never touches it.
- Settings has no other profile fields — no allergies, no conditions.

### 7.2 Hub
- `hub/src/types` `AppId` += `'saude'`; `config.ts` `SAUDE_URL`
  (`http://localhost:5180`) in `APP_URLS` → origin allowlist follows automatically.
- `routes.ts` `APP_SOURCES` += `saude: 'orbit-saude'`;
  `NAVIGATE_SOURCES` += `'orbit-saude'`.
- Iframe **permanently mounted** (like finance/investment/fitness/goals) so the
  summary, badge and daily notification keep working on other tabs.
- `useSaudeBridge.ts` + `SaudeSummary`:
  `{ loaded, total, expiredCount, expiringCount, nextExpiring: {name, expiresOn} | null, needsReviewCount, pendingCount,
     documentCount, nextFollowUp: {title, personName, date} | null }`.
  The card also shows "Exam due: vitamin D (June)" when a follow-up date is within 30 days.
- Dashboard card "Saúde": expired (red) · expiring soon (amber) · awaiting review.
  `insights.ts`: "2 medicines expired — discard them", "Nothing valid for fever at home".
- `orbit:attention` with `pending = expiredCount + needsReviewCount`.

### 7.3 Standard bridges in the new app
`orbitHub.ts` (copied), `useTheme.ts` (copied, `orbit-saude`), `RouteBridge`,
`SaudeBridge` (summary), "Back to Orbit" sidebar button.

### 7.4 Optional, later
- **goals-tracker**: a treatment course ("antibiotic 2×/day for 7 days") could post a
  temporary habit. Needs a new message type there; not in v1.
- **finance-tracker**: pharmacy spend per purchase. Not in v1.

### 7.5 Suite plumbing
`run-all.sh` and `.claude/launch.json` (+ `saude` :5180, `saude-api`
:8748), `test-all.sh` packages, root `CLAUDE.md` (apps table, protocol §§, source
table), new `saude/CLAUDE.md`, `strictPort: true`.

---

## 8. UI / UX

**Visual language**: Orbit's slate base and dark mode; accent **teal** (calm, "care",
not used by the other apps), red only for expired/blocked, amber for expiring/unverified.
Rounded-2xl cards, large symptom tiles with lucide icons, one primary action per
screen. Bottom sheet for detail on narrow widths, side panel on wide. Motion: tile
press scale, sheet slide-up; respects `prefers-reduced-motion`.

**Navigation** (sidebar like the other apps): Feel · Cabinet · Expiry · **Records** · Add · Settings.

```
┌ Feel ─────────────────────────────────────────────────────┐
│ Como você está?   Para: (● Vadym) ( Esposa )  [🔎 …    ]  │
│ ⚠ 2 expired · 3 expire this month                  [View] │
│                                                           │
│ Recent:  (Headache) (Heartburn)                           │
│                                                           │
│ PAIN                                                      │
│ [🧠 Headache 3] [⚡Migraine 1] [🦷 Tooth 2] [🦴 Back 2] …   │
│ FEVER & FLU                                               │
│ [🌡 Fever 2] [🤧 Cold 1] …                                 │
│ DIGESTIVE                                                 │
│ [🔥 Heartburn 1] [🤢 Nausea 0] …   ← 0 = dimmed, "buy"     │
└───────────────────────────────────────────────────────────┘
```
Tile badge = how many valid medicines you own for it; 0 → dimmed with a
"nothing at home" hint (feeds the shopping list).

```
┌ Headache ─────────────────────────────────────────────────┐
│ CAN TAKE NOW                                              │
│ ● Tylenol 750       paracetamol 750 mg      ✓ verified    │
│   Relieves mild–moderate headache in ~30 min              │
│   [any time] [with or without food]      exp 08/2027      │
│ ● Advil 400         ibuprofen 400 mg                      │
│   [with food] [not on empty stomach]       exp 01/2027    │
│ NOT RIGHT NOW                                             │
│ ○ Dorflex           next possible 16:40 (same dipyrone)   │
│ EXPIRED                                                   │
│ ○ Neosaldina        expired 03/2026        [Discard]      │
└───────────────────────────────────────────────────────────┘
```

```
┌ Tylenol 750 ───────────────────────────── ✓ verified ─────┐
│ FOR HEADACHE                                              │
│ Reduces pain signalling in the brain; works in ~30 min,   │
│ lasts 4–6 h.                                              │
│ ┌ Your dose ────────────────────────────────────────────┐ │
│ │ 1 tablet · 750 mg      every 6–8 h · max 4 / 24 h     │ │
│ │ Based on 82 kg (Fitness, 12 Dec)                      │ │
│ └───────────────────────────────────────────────────────┘ │
│ WHEN & HOW  [🕒 any time] [🍽 with or without food]        │
│ WATCH OUT   no alcohol · max 3 days without a doctor      │
│ ALSO FOR    fever · toothache · muscle pain               │
│ PACKAGES    08/2027 · Bathroom · 14 left                  │
│                                      [ I took it ✓ ]      │
│ Based on the leaflet. Not medical advice.                 │
└───────────────────────────────────────────────────────────┘
```

**Add flow** (one screen, three fields visible): Name → Expiry (big MM / YYYY
wheel) → Location chips → Save. "More" reveals quantity, opened date, photos.
After Save the card appears in Cabinet with a shimmering "Classifying…" state;
when done it turns into "Review" (amber) and the hub badge ticks up.

**Review screen**: two columns — photo left, extracted profile right, each section
editable inline; symptoms as toggleable chips; language tabs PT/UK/EN to proof-read.
One big **Confirm** button.

**Expiry page**: vertical timeline grouped Expired / This month / Next 3 months /
Later, each row with Discard / Used up / Bought new (pre-fills a new package).

```
┌ Records ── Para: (● Vadym) ( Esposa ) ───── [+ Adicionar] ┐
│ [🔎 colesterol…]  [Todos][Exames][Receitas][Laudos][Vacinas]│
│ ┌ Trends ──────────────────────────────────────────────┐  │
│ │ LDL  142 → 128 → 115 ↘   Vit D  18 → 31 ↗   Glicose  │  │
│ └──────────────────────────────────────────────────────┘  │
│ 2026                                                      │
│ 📄 12 Nov  Hemograma + lipidograma · Fleury    ⚠ 2 fora   │
│ 💊 03 Mar  Receita — Dr. Silva · Amoxicilina   ↔ cabinet  │
│ 2025                                                      │
│ 🩻 20 Aug  Ultrassom abdominal · Delboni        repeat 08/26│
└───────────────────────────────────────────────────────────┘
```
Upload: a drop zone that accepts several files at once; each becomes a card with
"Reading…" then the extracted title/date for a quick check (same review pattern as
medicines, but lighter — no confirm step needed, just edit if wrong).

**Accessibility**: 44 px targets, everything keyboard-reachable, text never only
colour (expired = red + icon + word), Ukrainian strings tested for length overflow.

---

## 9. Project layout

```
saude/
  CLAUDE.md  PLAN.md
  src/
    bridge/        orbitHub.ts RouteBridge.tsx SaudeBridge.tsx BodyProfileListener.tsx
    data/          symptoms.ts  i18n/{pt,uk,en}.ts
    hooks/         useTheme.ts useLang.ts useNow.ts useExpiryNotifications.ts
    store/         cabinetStore.ts (server cache)  uiStore.ts
    api/           client.ts (typed fetch + SSE)
    utils/         dosing.ts expiry.ts ranking.ts search.ts interactions.ts backup.ts
    pages/         Feel.tsx Symptom.tsx Cabinet.tsx MedicineDetail.tsx Add.tsx Review.tsx Expiry.tsx
                   Records.tsx DocumentView.tsx LabTrends.tsx Settings.tsx
    components/    layout/ symptoms/ medicine/ packages/ shared/
  server/
    server.js  store.js (atomic writes, backups)  classify/{worker.js,prompt.js,schema.js}
    test/      api, store, worker (Gemini client mocked)
```

Tests (vitest, `TZ=America/Sao_Paulo`): `dosing` (bands, mg/kg caps, rounding down,
cross-product ingredient totals, interval), `expiry` (MM/YYYY end-of-month, opened
shelf life, month rollover), `ranking`, `search` (accents, Cyrillic), `interactions`,
schema validation of Gemini output, server API via supertest on a temp `DATA_FILE`,
hub relay branches.

---

## 10. Delivery phases

1. **Skeleton & cabinet** — scaffold app + server, data model, CRUD for medicines and
   packages, expiry logic and Expiry page, i18n, theme, backup. Manual info entry.
2. **Classification** — worker, Gemini identify + structure calls, key resolution,
   review screen with sources, SSE status.
3. **Symptom finder & dosing** — taxonomy, Feel/Symptom/Detail pages, `resolveDose`,
   dose log, interval / daily-max checks.
4. **Orbit integration** — hub AppId/card/badge/insights, fitness `body-profile`
   bridge, notifications, run/test scripts, CLAUDE.md docs.
5. **Medical records** — document upload/storage per person, Gemini reading (1 call per
   upload), Records timeline + search, document view, lab trends, prescription ↔
   cabinet links, follow-up dates, ZIP backup/share.
6. **Polish & extras** — photos/vision, shopping list, barcode scan (EAN → name),
   iOS Shortcut endpoint, goals/finance hooks.

Phases 1–3 give a usable standalone app; 4 makes it part of Orbit; 5 adds the archive
(it doesn't depend on 2–4, so it can move earlier if you want the papers in sooner).

---

## 11. Open decisions

1. ~~Classification route~~ — decided 2026-12-15: Gemini, with event-scout's key.
2. ~~Whose medicine~~ — decided: you and your wife (§2.8).
3. ~~Country~~ — decided: Brazil only (ANVISA bula).
4. ~~Default UI language~~ — decided: PT-BR.
5. ~~Name~~ — decided: **Saúde**.
