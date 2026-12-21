# Event sources — research notes

Research performed 2026-07-24 to decide how "Research" would actually fetch real event
data for Brazilian cities. Verified with live HTTP requests (curl) against the real
sites/APIs, not just documentation reading.

## Decision: Sympla (scraped public listing page) is the v1 source

Sympla (sympla.com.br) is Brazil's largest event platform and covers essentially every
category we care about — shows/concerts, teatro, esportes, cursos e workshops, congressos
e palestras, stand up, etc. — under one roof, from one city listing page.

**Their public API is not usable for discovery.** `developers.sympla.com.br` only exposes
organizer-scoped endpoints (your own events' tickets/orders/participants), requiring a
Sympla account token. There is no documented "search public events by city" endpoint.
Third-party paid scrapers (Apify, GeckoAPI) exist specifically because of this gap — even
commercial players resort to scraping.

**So we scrape the public listing page** at `sympla.com.br/eventos/{cidade-slug}-{uf}`,
e.g. `florianopolis-sc`. This is the same public, unauthenticated HTML a browser gets —
no login, no paywall. For a low-frequency personal tool (click a button, once in a while)
this is a reasonable, respectful use.

### What the HTML actually looks like

Confirmed via `curl` (not just visual inspection) — for cities with a curated SEO landing
page (confirmed: Florianópolis, São Paulo, Curitiba), the event list is **server-rendered**
directly in the HTML:

```html
<a href="https://bileto.sympla.com.br/event/123166?..." class="sympla-card ..."
   data-name=" SERGINHO LACERDA em FLORIANÓPOLIS/SC - VIDA DE PAI " data-bannerid="...">
  <img class="..." src="https://assets.bileto.sympla.com.br/.../xxx.webp" .../>
  <div class="...">
    <h3 class="...">SERGINHO LACERDA em FLORIANÓPOLIS/SC - VIDA DE PAI</h3>
    <p class="...">Teatro Dionísio - Florianópolis, SC</p>
    <div class="..."><div class="..."><div class="...">Domingo, 02 de Ago às 17:00</div></div></div>
  </div>
</a>
```

Stable extraction points (avoid the hashed CSS classes like `pn67h1f`, which look
auto-generated and could change on redeploy):
- `a.sympla-card` — one per event; `sympla-card` reads as an intentional, stable class name
- `data-name` attribute → event title (fallback: first `h3` text)
- first `<p>` inside the card → `"{venue} - {city}, {uf}"`
- remaining card text, matched against a day-of-week + `às HH:MM` regex → date/time label
- `href` → link to the Sympla ticket/event page
- `img[src]` → banner image

**No explicit category field is present per card.** The only server-rendered filter
controls on the page are "Data" and "Preço" — there's no category chip in the SSR HTML,
and guessing category-scoped URLs (`/eventos/shows/florianopolis-sc`, etc.) did not work
(falls back to the generic empty-search page). So **category is inferred client-side from
the event title** using Portuguese keyword heuristics (see `server/sources/categorize.js`)
— good enough for filtering, not perfect. This is documented as a known limitation.

### Known limitation: smaller cities may return zero results

Confirmed by testing: Florianópolis, São Paulo, and Curitiba all return a fully
server-rendered event list. **São José, SC and Balneário Camboriú, SC both bailed out to
client-side rendering** (`BAILOUT_TO_CLIENT_SIDE_RENDERING` + an `empty-search` placeholder
in the static HTML) — meaning Sympla appears to only pre-render a curated set of
"big"/SEO-relevant cities server-side, and defers everything else to a client-side search
call we can't easily reverse-engineer without a real browser (couldn't inspect via the
Browser pane — sympla.com.br is blocked by browsing policy there; tried query-param
variants like `?s=`, `?cidade=&uf=` too — none triggered SSR for the smaller cities).

**Practical effect**: research works great for Florianópolis and any other city big enough
to have its own Sympla SEO page (state capitals and other major cities generally do). For
a smaller pinned city with no dedicated page, the app will honestly show "no events found
from this source" rather than fail or fabricate data — this is a normal empty state, not
a bug. This is worth knowing going in, since two of the three cities named up front
(São José, Balneário Camboriú) fall into this bucket today.

## v2 sources added 2026-07-24 — "find much more"

Requested: more government sources, popular event-posting Instagram pages, and
"interesting places" (specific venues). Researched each properly rather than assuming.

### SESC Santa Catarina (`sesc-sc.com.br/agenda/`) — added

The standout find. Real, current, server-rendered event cards (`.col-3.item`), not a
JS app. Has its own internal per-city filter — `POST /agenda/` with body
`buscaCidade={id}` (their own internal city ids, extracted from the page's own
`<select>` and hardcoded in `server/sources/sescSC.js`) — confirmed via curl to return
different, correct results per city (31 events for Florianópolis, 4 for Balneário
Camboriú, 9 for São José). Bonus: the URL slug itself encodes SESC's own event-type
taxonomy (`/agenda/teatro/...`, `/agenda/literatura/...`, `/agenda/cinema/...`), which
is a more reliable category signal than title keywords, so it's tried first before
falling back to the keyword heuristic. Statewide/SC-only — skipped (not "failed") for
non-SC cities.

### FCC — Fundação Catarinense de Cultura (`cultura.sc.gov.br/programacao`) — added

The state's own cultural agenda — this is what actually satisfies "interesting places":
it's the aggregated calendar for Santa Catarina's flagship venues (Teatro Álvaro de
Carvalho, Centro Integrado de Cultura / MASC, Museu Histórico de SC, Biblioteca Pública
de SC), almost all physically in Florianópolis. Clean, non-hashed CSS classes
(`.ic-event`, `.ic-day`/`.ic-month`/`.ic-year`, `.ic-place`, `h2 > a` for title) — looks
like a Joomla "iCagenda" calendar component. No per-city filter exists, so it's attached
statewide whenever an SC city is researched — since a same statewide event would
otherwise appear once per pinned SC city, the `/api/research` handler in `server.js`
dedupes the final event list by `id` after aggregating across cities (a real bug caught
in testing: pinning both Florianópolis and Balneário Camboriú produced 27 duplicate
cards before the fix).

**v2.1 fix — chronological listing was hiding almost everything interesting.** The
plain `/programacao` view is sorted by day, and long-running exhibitions get relisted
once per day they're open — so the first several pages were 100% exhibitions, the same
~20 of them over and over, with actual concerts/plays/talks buried dozens of pages deep.
Two fixes:
1. **Fetch by type instead of chronologically.** The site itself groups events at
   `/programacao/tipo/{tipo}` (`musica`, `teatro`, `danca`, `cinema`,
   `evento-cultural`, `exposicao`) — fetching each type's own paginated list directly
   gets real variety (concerts, plays, talks) instead of whatever repeats most in the
   day-by-day view. `exposicao` itself is capped to fewer pages since it's the
   repetitive one; the rarer types get more.
2. **Dedupe recurring instances properly.** Each daily re-listing of the same
   exhibition has an identical URL except for a `?date=...` query param — stripping
   that before hashing the id collapses "the same exhibition, 20 different days" into
   one card, which is also what freed up page budget to reach real one-off events.

**v2.1 fix — missing images.** The listing cards themselves never had an `<img>` (that
was a v2 bug, not a source limitation) — the image and full description live on each
event's own detail page as standard `og:image`/`og:description` meta tags, which we now
fetch per event (6-way concurrency, ~40 events in ~8s). One more bug caught here: the
site's own `og:description` is double-HTML-escaped in places (a literal `&amp;nbsp;`
in the raw attribute) — fixed by re-parsing the string as HTML and reading `.text()`.

### Instagram — investigated, deliberately not built (superseded — see v6, 2026-07-26)

Researched properly rather than assuming either "easy" or "impossible": there is
**no compliant, reliable way to auto-pull "latest posts from account X"** in 2026.
- The Graph API only exposes accounts that explicitly authorize your app (Business/
  Creator accounts only) — no public-discovery surface. The one public-content API
  (Meta's Content Library) is gated to approved academic/non-profit researchers, not
  personal apps, and now carries real fees.
- Unauthenticated scraping still technically works but Instagram aggressively rate
  limits/blocks it, and their ToS explicitly prohibits automated collection. *Meta v.
  Bright Data* (Jan 2024) narrowed the *legal* risk for logged-out scraping of public
  data specifically in the US — but that doesn't make it reliable, doesn't cover
  Brazil's LGPD, and doesn't stop Meta from blocking the requests outright.
- The one genuinely low-risk piece — the public `oembed.instagram.com` endpoint — only
  embeds a **single already-known post URL**. There's no "list account X's recent
  posts" call hiding behind it. It can't power discovery at all.

**Decision: skip.** Building this would mean either violating Meta's ToS with scraping
that breaks unpredictably, or promising "auto-discovers events from Instagram" when
that's not actually possible without the account owner's cooperation. If useful later,
the only honest version of this feature is a manual "paste a post URL to embed" import
— curation, not automated research — and that's a different feature, not built here.

## Other sources investigated and why they're not in v1/v2

| Source | Verdict | Why |
|---|---|---|
| **Eventbrite Brasil** | Skip | Public `events/search` API was deprecated in 2020; remaining API is organizer-scoped. ToS explicitly prohibits scraping/crawling (unusually explicit vs. other BR sites) — not worth the risk for something with no other prohibition upside. |
| **Even3** (academic/tech conferences — would've been great for "professional" events) | Deferred | Public listing page is 100% AngularJS client-rendered (`ng-repeat`); the real data comes from `POST /auxiliar/retornarlistaevento/`, which requires a CSRF-style `requestVerificationToken` **and possibly a reCAPTCHA token**. Confirmed via their own `EventosSvc.js`. Too fragile/brittle for a script — needs a headless browser to get past the token dance reliably, which is a much bigger lift than Sympla's plain HTML fetch. Worth revisiting later with Playwright/Puppeteer if professional/tech coverage turns out thin. |
| **Ingresse** / **Bilheteria Digital** | Deferred / Skip | Ingresse has a developer portal but it's organizer/ticketing-oriented (unclear if discovery-by-city works without approval — needs manual signup to verify). Bilheteria Digital has no public API or docs at all — only consumer apps. |
| **Guia da Semana** | Skip | `guiadasemana.com.br/florianopolis/agenda` 301-redirects to a generic `/agenda` page — Florianópolis doesn't appear to be one of their covered cities. |
| **Fundação Franklin Cascaes** (Florianópolis municipal culture) | Deferred | The dedicated "agenda de eventos" tool is dead (most recent real entry from 2017). The homepage's news feed IS live/scrapeable (real July 2026 articles confirmed), but it's news-style — dates attached to articles about culture, not clean discrete events with venue+time — lower value than FCC/SESC. Worth adding later as a lower-confidence supplemental feed. |
| **Prefeitura de Florianópolis (PMF) general agenda** | Skip | Technically scrapeable (filters for month/year 2021–2031 exist), but the underlying data hasn't been populated with current events — default view showed 2016–2019 entries. Tool is effectively abandoned even though the front-end still runs. |
| **Santur / Descubra Santa Catarina** (state tourism) | Skip (for now) | `descubra.sc.gov.br` currently shows "Portal Temporariamente Indisponível" — Brazilian electoral law (Lei 9.504/1997) restricts institutional-advertising content during 2026's election period. Worth revisiting after October 2026. |
| **Mapa Cultural de Santa Catarina** (`mapacultural.sc.gov.br`) | Not yet checked | Flagged as a possibly more structured statewide cultural directory — not fetched/verified yet, candidate for a future pass. |

## v3 — Activities (2026-07-24): "not an event, but an activity"

Requested: painting/craft workshops, hiking/trails, wine or food tasting, tours —
things you book and do rather than attend at a fixed showtime. Given their own `kind:
'activity'` (vs `'event'`) throughout the pipeline, their own category set (`tour`,
`workshop`, `gastronomy`), and their own tab in the UI rather than being mixed into the
general event list.

### Sympla's own activity taxonomy — added

Sympla's `sitemap-categorias.xml` revealed its full category taxonomy, combinable with
a city as `sympla.com.br/eventos/{cidade}-{uf}/{categoria}`. Two categories are
activities rather than ticketed one-time events:
- **`experiencias`** ("Passeios e Tours") — mixes guided tours/museums with
  workshops/oficinas under one taxonomy entry; split by keyword
  (`server/sources/categorizeActivity.js`) into `tour` vs `workshop`.
- **`gastronomico`** ("Gastronomia") — food/wine tastings, festivals; a coherent
  category on its own, mapped straight to `gastronomy`.

Confirmed via curl with real results: "Trilha da Pedra Branca" (a well-known
Florianópolis hiking trail), "Namastrek: Trilha + Yoga", multiple collage/photography/
craft workshops, "Cura: uma degustação Guiada de Queijos Brasileiros", "Wine Experience
Brazil". Same `a.sympla-card` markup as the general listing, so `sympla.js` was
refactored to share one card parser across all three page types (general + 2 activity
categories). One dedup subtlety: an event correctly identified via these category pages
is a *stronger* signal than our keyword-guessed event category, so it's removed from
the general event list rather than appearing twice (once vague, once precise).

### SESC-SC — two slugs reclassified as activities

Already-integrated SESC-SC turned out to have two event-type slugs that are activities,
not scheduled events: `atividade-fisica` (e.g. "Caminhadas na Natureza" — guided nature
walks) and `trabalho-com-grupos` (hands-on group workshops). No new source needed —
just a small `SLUG_ACTIVITY` map in `server/sources/sescSC.js` alongside the existing
`SLUG_CATEGORY` one.

### Other activity platforms investigated

| Source | Verdict | Why |
|---|---|---|
| **Civitatis** (tours: walking tours, day trips, surf lessons) | Blocked | Confirmed real, server-rendered, scrapeable-looking content exists (verified by a research pass) — but direct `curl` requests get HTTP 406 even with a full browser-header set (Accept, Accept-Language, `sec-ch-ua`, `Sec-Fetch-*`), meaning some form of TLS/request-fingerprint bot detection rejects non-browser HTTP clients outright. A plain Node `fetch()` backend would hit the same wall — would need a real headless browser (Playwright/Puppeteer) to get past it, which is a bigger architecture change than the rest of this app uses. Deferred, not built. |
| **GetYourGuide** | Skip | Blocked by bot-detection (403) *and* ToS explicitly prohibits "bots, spiders, crawlers." Two independent reasons not to build this. |
| **Airbnb Experiences** | Skip | `robots.txt` explicitly disallows `/experiences/` and `/things-to-do` for AI-agent user agents by name, ToS bans scraping outright, and direct fetch returns 403. Same category of "no" as Instagram — technically blocked and explicitly prohibited, not worth working around. |
| **Fever** (feverup.com — paint-and-sip, immersive experiences) | Deferred | Technically easy — real server-rendered activities confirmed for São Paulo (e.g. "An Idiot's Guide to Wine"). But Florianópolis's own catalog is currently thin (mostly ticketed Candlelight concerts, a "coming soon" placeholder for experiences) — low yield today for the extra integration work. Worth revisiting if Floripa's inventory grows. |

## v4 — "special places" and recurring events (2026-07-24)

Requested: find venues that post their own events (the motivating example: Villa
Romana Shopping hosts "Sexta Jazz AF," a recurring Friday-night jazz series run by
Aliança Francesa Florianópolis), see their schedule, and not miss recurring ones. Plus
two more date-range filters.

### floripa.com — added

Research confirmed "Sexta Jazz AF" is real (monthly, not weekly as guessed — free,
G2 floor of Villa Romana Shopping, ~20h Fridays, run by Aliança Francesa Florianópolis).
Rather than building one scraper per venue (a shopping mall's own site turned out to be
a WordPress news blog mixing store openings with actual events — low signal), found
**floripa.com**, a dedicated Florianópolis event-listing site with its own
`eventos-sitemap.xml` (116 real, current events at time of writing — malls, bars,
theaters, conferences, festivals). This is what actually satisfies "include venue
pages as sources": floripa.com itself already aggregates individual venues' own
programming (Villa Romana Shopping, Pátio Milano, Centro Integrado de Cultura, small
bars/venues like Bro Cave Pub), so integrating one well-structured aggregator covers
many "special places" at once instead of chasing each mall's own website.

**Structure**: WordPress + Elementor + JetEngine. No `og:image`, no schema.org Event
markup (only generic Yoast SEO breadcrumb/website JSON-LD) — so listing pages don't
carry dates and detail pages need pattern-matching against the rendered widgets rather
than a clean API. Reverse-engineered via two real examples: the primary event's
date/venue fields are identified by which icon image precedes them (`calendar_month.svg`
→ date text in the next `.jet-listing-dynamic-field__content`; `Frame-72.svg` → venue in
the next `h2.elementor-heading-title`) — confirmed reliable because the hero section
always appears before any "related events" widget further down the page, so `.first()`
correctly targets the primary event, not a sidebar suggestion. Images: no `og:image`,
but the site's own native cover photo (`wp-content/uploads/2026/...`) is preferred when
present; many events are cross-listed from Sympla and only have Sympla-hosted images,
used as a fallback.

**Cost**: unlike the other sources, the listing page carries no dates at all, so every
event needs its own page fetch — 116 total, capped to the 40 most recent (tail of the
sitemap) to keep a research run reasonably fast (~8s at 8-way concurrency). Scoped to
Florianópolis specifically (not statewide like SESC-SC/FCC) via a new `scopeCity` field
on the source registry, alongside the existing `scopeUf`.

**Honest limitation**: the *specific* Sexta Jazz edition isn't guaranteed to be in the
site's current sitemap at any given moment — it's monthly, and floripa.com only has an
article for whichever edition is currently announced (an article found via web search
for a specific July 25 date had already 404'd by the time this was tested a day
earlier). The source is real and valuable, but it surfaces whatever's currently
published, not a promise that every specific recurring series always has a live post.

### Recurring "toda sexta"-style events now get a date

Some listings (from any source) are a recurring weekly slot with a title like "TODA
QUINTA - KARAOQUINTA" and no parseable single date in the text — previously these got
`startDate: null` and only ever showed up under the "Todos" filter, i.e. exactly the
kind of thing you'd miss. `server/sources/dateParser.js` now detects `toda(s)
{dia-da-semana}` in the title and computes the *next* occurrence of that weekday
(defaulting to 20:00, since the actual time isn't in the title) as a fallback, after a
real date-parse attempt fails. Applied to every source via a shared
`parseDateWithRecurringFallback()` wrapper. Verified: "TODA QUINTA - KARAOQUINTA" on a
Friday now resolves to the following Thursday.

### Date range filters

Added **"Próximo mês"** (already effectively covered by the existing 30-day window,
kept as-is) and **"Próximos 3 meses"** (new, 90-day window) alongside the existing
hoje/7 dias/todos options.

## v5 — the Startup Summit gap (2026-07-24)

Flagged as a concrete miss: **Startup Summit 2026** (Aug 26–28, CentroSul,
Florianópolis — one of Latin America's largest tech/startup/innovation conferences,
200+ speakers, ~10,000 attendees, run by ACATE + Sebrae Startups). Investigated three
real technical paths to auto-source it, all genuine dead ends rather than something
skipped for convenience:

1. **`startupsummit.com.br` itself** — a pure client-rendered SPA (Vue, built on a
   white-label template literally named `blueticket-hotsite`). Every path, including
   `/programacao`, `/agenda`, `/sobre`, returns the identical 1774-byte empty shell —
   no server-rendered content anywhere to scrape.
2. **Blueticket** (`blueticket.com.br`) — the ticketing platform behind that hotsite,
   headquartered in Florianópolis, plausibly the dominant local platform for events
   that don't use Sympla. Its own search page is a Nuxt.js SPA with the same
   loading-shell problem. Found real API hosts in its JS bundles
   (`api2.blueticket.com.br`) but couldn't identify a working public search/events
   endpoint through static analysis alone (direct guesses 404'd) — would need a real
   browser to observe the actual network calls, and the domain is blocked for
   interactive inspection in this environment. Not pursued further as a general
   source; may be worth a dedicated headless-browser pass later given how much it
   could unlock (any Blueticket-ticketed event, not just this one).
3. **ACATE** (`acate.com.br`, `sc.acate.com.br`) — the natural aggregator for exactly
   this kind of professional/tech event (100+ events/year), and it does have a public
   agenda page (`sc.acate.com.br/agenda-de-eventos-publica`). But every page on both
   ACATE domains returns Cloudflare's "Just a moment..." bot-challenge (HTTP 403) —
   blocked at the infrastructure level, not something a `fetch()` call can get past.

**Decision**: added `server/sources/curatedEvents.js`, a small hand-maintained list
for exactly this situation — flagship events real people would want to know about,
whose actual sources are currently unscrapeable. Explicitly not pretending to be an
automated scraper; it's `source: "curated"` in the data so it's honestly labeled.
Currently holds one entry (Startup Summit 2026); update the file by hand when another
significant recurring event keeps getting missed. Note that **floripa.com already
independently surfaces an adjacent satellite event** — "FRAX23 – Edição Startup
Summit" (a fringe event tied to the main conference) — which shows the aggregator
approach is working as intended even where it can't reach the flagship event itself.

## v6 — triage/status feature + more sources, and Instagram revisited (2026-07-26)

Requested: a "not interested" trash/status lifecycle with stats (see the app itself —
no new source work needed there), plus research into more places to find events,
explicitly including Instagram again despite the v2 "deliberately not built" verdict
above. Asked directly, and **chose to proceed with automated Instagram scraping
anyway**, overriding the recommended manual-import alternative — built per that
explicit choice, with safety boundaries applied unilaterally (no real login
credentials ever handled, no paid residential-proxy infrastructure).

### UFSC SeCArtE (`secarte.ufsc.br/agenda-cultural/`) — added

Confirmed live via direct fetch: uses the **All-in-One Event Calendar** (ai1ec)
WordPress plugin, whose markup is the cleanest of any source integrated so far. Each
day-group's own anchor href embeds an explicit `exact_date~D-M-YYYY`
(`server/sources/ufscAgenda.js`), so there's no month-name/year-inference guessing
needed at all — a first for this app. Each event's `.ai1ec-event-time` text (e.g. "jul
27@9:00 – 17:30") supplies the start time; `data-end` on the event div gives a precise
ISO end timestamp, confirming the source is unusually well-structured (not used
directly — `EventItem` has no end-date field — but it's a strong reliability signal).
Adds real academic/institutional coverage (book fairs, exhibitions, historic-fortress
open days) not present in any other source. Statewide-SC scoped like FCC/SESC-SC
(UFSC is Florianópolis-based, but reasonable to surface to any SC-pinned city).

### Mapa Cultural de Santa Catarina — attempted, currently unreachable

Flagged in the v2 table as "not yet checked." Followed up this round: the underlying
open-source "Mapas Culturais" platform documents a public, unauthenticated
`/api/event/find` JSON endpoint — would be the cleanest integration path of any source
if it worked. But `mapacultural.sc.gov.br` itself doesn't respond — connection times
out on both port 80 and 443 (verified directly with `curl -v --max-time 15`, not just
the research agent's own tooling), despite DNS resolving correctly. Not a scraping
problem — the server isn't answering at all right now. Not built this round;
revisit later in case the instance comes back up. If it does, use the documented JSON
API directly rather than HTML scraping (a sister Mapas Culturais instance confirmed
the HTML view is a client-rendered SPA with no server-rendered data to scrape anyway).

### Instagram — re-attempted per explicit request (`server/sources/instagram.js`)

The v2 constraints haven't gone away — if anything they've tightened: Instagram now
serves full profile data only through **authenticated GraphQL calls requiring a
logged-in session** (the old `window._sharedData` approach is retired), and even
logged-out access that does work gets IP-flagged within roughly a few hundred requests
without residential-proxy rotation. Built anyway, with hard boundaries this app
enforces itself rather than relying on the user to ask for them: **no login, ever**
(this app never sees or stores real Instagram credentials) and **no paid proxy
infrastructure** (that crosses from "personal low-frequency tool" into commercial-scale
evasion, which isn't something to build here regardless of what's asked).

**What it actually does**: a headless Playwright/Chromium browser visits each watched
handle's public profile logged-out and extracts whatever's visible in the DOM — post
links, alt-text captions, thumbnail images. No scrolling, no interaction, no attempt
to get past a login wall if one appears. Dates are guessed from caption text using the
same keyword/recurring-weekday fallback as other sources, but expect `startDate: null`
far more often here — captions have no structured date format at all.

**Honest expectation, stated plainly**: this will likely return **zero results for
many or most watched accounts, much of the time**, and could stop working entirely
without warning if Instagram tightens logged-out access further. That's not a bug to
fix later — it's the deliberate tradeoff of building this without login/proxies. Per
an explicit choice made when this was scoped: **fail silently per account, but report
status honestly** — each watched handle shows its own ok/error/count in the research
source-status line (`instagram:handlename: ok (3)` / `instagram:handlename: falhou`)
rather than one opaque "Instagram: failed" covering every account.

**Seed watchlist** (found via research into event-focused accounts for
Florianópolis/SC — user-editable in the app, not fixed): `@festaerole.floripa`,
`@floripa.conecta`, `@culturaeturismosj` (São José), `@descubrasc` (statewide SC).
Curitiba and São Paulo accounts weren't seeded by default since no city in either
state is currently pinned in this app's data — the watchlist works for any UF once a
handle for it is added by hand.

## v7 — Sympla was quietly starved to ~4 events (2026-07-26)

Reported directly: the app was showing far fewer events than the real Sympla site,
including missing theater/comedy shows that clearly exist live. Investigated and
confirmed: Sympla has redesigned its frontend on Next.js since the v1 research, and
the plain listing page (`sympla.com.br/eventos/{cidade}-{uf}`) now only
server-renders a handful of "trending" cards (confirmed: exactly 4 for
Florianópolis) before bailing to client-side data fetching — our `a.sympla-card`
HTML scrape only ever saw those 4, silently, with no error (the request succeeds,
it just returns far less than it used to). This wasn't caught until directly
compared against the live site, since a partial-but-real result looks identical to
a healthy one from the app's own logs (`sympla: ok (34)` — the count just included
30 real activities from a different page, masking that the *event* list had
collapsed to almost nothing).

**Fix**: captured the live page's own network traffic with Playwright (already a
dependency for the Instagram source) and found the unauthenticated JSON API it
calls after hydration: `www.sympla.com.br/api/discovery-bff/search/category-type
?city={slug}&category=city&page=N&limit=50`. Confirmed via direct `curl` (no
browser, no auth, no cookies needed) — returns clean paginated JSON with a
`total` count, precise ISO `start_date`, full `location` object, and a stable
numeric `id`. `server/sources/sympla.js` now paginates this endpoint (capped at
200 events/city) instead of scraping cards for the general list. Result for
Florianópolis: **192 real events, up from 4** — including the missing
theater/comedy shows. The two activity-category pages (`experiencias`,
`gastronomico`) still server-render real cards and are untouched.

**Bonus**: this also fixes the v1-documented "smaller cities return zero"
limitation — those cities were bailing to client-side rendering for the *same*
underlying reason, and the new API isn't picky about city size. Verified: Balneário
Camboriú (previously 0) → 101 total events; São José (previously 0) → 29.

**Dedup note**: both feeds can describe the same real event. The API gives a
direct numeric `id`; the activity-category HTML cards' `href` ends in that same
numeric id, so both are normalized to the same `sympla-{id}` — letting the
existing "activity tag is a stronger signal than the general list" dedup keep
working exactly as before, just against a much bigger general list now.

**Recurring-listing quirk found along the way**: a "TODA QUINTA"-style recurring
event's `start_date` in Sympla's own database can be a stale one-off date (seen:
an April date for a listing that's clearly still running weekly in July) — with
past events now filtered everywhere (see below), that would make an obviously-live
recurring event silently disappear forever. Fixed by reusing the existing
recurring-weekday fallback (`dateParser.js`) whenever the API's own date has
already passed.

## Bug fix — past events were never actually excluded (2026-07-26)

Reported directly: events from *yesterday* were still showing up. `isWithinRange()`
in `src/utils/dateRange.ts` special-cased `range === 'all'` ("Todos") to return
`true` unconditionally, before ever checking the event's date against today — so
the "Todos" view (and only that view) never filtered out anything already in the
past. Fixed: the already-past check now runs first and applies to every range,
including "Todos"; the existing "no parseable date → only shown under Todos"
fallback is preserved for events whose date genuinely couldn't be determined.

## v8 — duplicates, richer categories, price (2026-07-27)

Reported directly: repeated events still showing up, categories too coarse
(wanted comedy and government/civic events split out), and no price/free
indicator. Three separate root causes found for the duplicates, plus two
additive changes for categories and price.

### Duplicate events — three distinct causes, three distinct fixes

1. **Cross-source duplication**: floripa.com cross-lists many Sympla events
   (documented back in v4), so the same real event appeared once via `sympla`
   and once via `floripa-com` with unrelated id schemes — the existing id-based
   dedupe couldn't catch it. Fixed with a second dedupe pass in `server.js`
   (`dedupeAcrossSources`) keyed on normalized title + exact `startDate`, using
   a source-priority order (sympla > sesc-sc > fcc-cultura-sc > ufsc-secarte >
   floripa-com > curated > manual > instagram) to decide which copy survives.
2. **Sympla's own id inconsistency**: confirmed via direct API probing that
   the discovery-bff API's numeric `id` field prepends `50` to older/shorter
   event ids (`url .../event/122132` → `api id 50122132`) but leaves newer
   7-digit ids untouched. This silently broke the "activity feed is a stronger
   signal, drop the general-list duplicate" dedupe added in v7 for exactly the
   affected events — the two feeds' ids just didn't match. Fixed by deriving
   the id from the URL (same extraction the activity-card path already used)
   in both places instead of trusting the API's `id` field directly.
3. **Recurring series/multi-day listings posted as separate entries**:
   - Sympla: some organizers post the same recurring workshop as a distinct
     listing per session instead of one recurring event — confirmed one real
     example ("EnergoLab+") posted **19 separate times**, one per date. Fixed
     in `server/sources/sympla.js` (`collapseRecurringSeries`): group by
     normalized title + organizer id, keep only the soonest upcoming instance,
     note "(+N datas)" in its label rather than silently dropping the rest.
   - UFSC SeCArtE: a multi-day exhibition repeats under the *same*
     `ai1ec-event-id` on every day-group it spans (already noted in v6, but not
     fixed then) — confirmed "Boi da Magia" appeared 4×, one per open day.
     Fixed in `server/sources/ufscAgenda.js` the same way: group by that real
     id, keep the earliest date, note "(+N dias)".

   Result on a real research run: duplicate titles dropped from 18 to 2 (the
   two remaining are genuinely distinct Sympla listings — different dates,
   different organizer sub-accounts — not a bug).

### Categories: split out comedy, added government

Comedy/stand-up shows were bucketed under `theater` since v1 — confirmed ~25
real events (an entire "Porão Comedy Club" circuit) were sitting under a
generic Teatro filter, findable only by reading titles individually. Split
into its own `comedy` category (`server/sources/categorize.js`, checked before
`theater` in the keyword rules — same file, so no cross-source changes needed
since every source already routes through this or an equivalent slug map).

Added a new `government` category for civic/public-institution events
(prefeitura, secretaria, audiência pública, edital público, dia de
gratuidade, etc.) — essentially unrepresented in current Sympla data (checked:
1 real match today, "Dia de Gratuidade | Fortalezas da UFSC") but a real and
sensible bucket for when public-sector events do show up, rather than have
them fall into `professional` or `other` by default.

Kept the taxonomy **flat** (not a nested category/subcategory system) — the
requested examples (comedy, government) read as siblings of the existing
categories, not children of one, and a two-level taxonomy would have meant
reworking the filter UI, grouping logic, and every source's category mapping
for comparatively little gain over just adding two more top-level buckets.

### Price / free

Investigated whether an exact price is obtainable per source:
- **Sympla**: probed the discovery-bff API for every plausible price field
  name (`price`, `min_price`, `ticket_price`, etc.) — none exist except a
  boolean `is_free`. Confirmed the natural next step (fetch the per-event
  detail page for an exact amount) is now blocked: Sympla's individual event
  pages are gated behind a **Queue-it virtual waiting room** (a bot/scalper
  protection layer), which a plain `fetch()` can't get through — so free/paid
  is knowable for Sympla, the exact amount isn't.
- **SESC-SC**: the existing card markup already has a real, easily-scraped
  price signal — either a `"Gratuito"` tag-but span (same element already
  parsed for category tags) or a plain `"A partir de R$ X"` paragraph next to
  it. 30/30 events on a live test came back with a price. No extra requests
  needed — this was sitting in already-fetched HTML.
- **FCC, UFSC, floripa.com, curated, manual, Instagram**: no price/free signal
  found or not worth the added fetch cost. `price` stays `undefined` for these
  — the frontend shows no badge at all rather than guessing, matching the "if
  possible" framing of the request.

`EventItem.price?: { isFree: boolean; label?: string }` — `label` only set
when SESC-SC gives a concrete amount. `EventCard` shows "Grátis" (green),
the concrete label if known, or "Pago" (neutral) as a fallback for Sympla's
known-paid-but-unknown-amount case.

## Architecture takeaway

The backend is written as a small **source adapter** interface
(`server/sources/index.js`) — `fetchEvents(cityName, uf) → Event[]`, with optional
`scopeUf` and `scopeCity` arrays for sources that only cover certain states or one city
(skipped, not reported as "failed", outside their scope) — specifically so more sources
(Even3 via headless browser, Franklin Cascaes' news feed, Mapa Cultural (pending —
currently unreachable, see v6), Civitatis or Blueticket via headless browser, etc.) can
be added later without touching the aggregation, categorization, storage, or frontend
code. A source can also return `{ events, subStatus }` instead of a plain array to
report per-item status individually — added for Instagram, where each watched handle
needs its own ok/error rather than one status for the whole source. Currently wired
up: **Sympla** (national, events + activities), **SESC-SC**, **FCC/cultura.sc.gov.br**,
and **UFSC SeCArtE** (all three Santa Catarina–wide), **floripa.com**
(Florianópolis-specific), a small **curated** fallback list for flagship events blocked
at the infrastructure level, and an **experimental Instagram** handle-watcher (no
login, no proxies, best-effort only) — seven sources, each either genuinely automated,
honestly labeled as experimental, or honestly labeled as not automated at all.

## v9 — retiring the per-site scrapers for Gemini + Google Search grounding (2026-08-05)

The site-specific scraper approach had reached diminishing returns: six modules
(`sympla`, `sesc-sc`, `fcc-cultura-sc`, `ufsc-secarte`, `floripa-com`, `instagram`),
each tied to one site's exact markup/API shape, each requiring its own bug-fix
history (see v1–v8 above) every time a site changed its frontend. Coverage was also
inherently narrow — new event sources meant writing a new scraper module rather than
just asking wider.

Replaced all six with a single `gemini-search` source
(`server/sources/geminiSearch.js` + `server/ai/geminiClient.js`): one Gemini API call
per pinned city, using the **Google Search grounding tool**
(`tools: [{google_search: {}}]`) so the model searches the live web — ticketing
platforms, cultural agencies, universities, venues, local press, public social posts —
rather than recalling from training data (which would risk hallucinated or stale
events). `curated` (the one genuinely hand-maintained source) and `manual`
(user quick-add) are untouched.

Two things worth remembering if this needs revisiting:
- As of writing this, Gemini's `google_search` tool **cannot be combined with
  schema-constrained JSON output** (`responseSchema`/`response_mime_type:
  application/json`) for the 2.5 model family — the API rejects that combination.
  Structured output here is prompt-enforced ("respond with a JSON array only") with
  defensive text parsing on our side, the same approach `ai/eventNote.js` already uses
  for Claude. Revisit if Google lifts this restriction — schema-constrained output
  would be strictly more reliable than prompt-enforced JSON.
- The old `SOURCE_PRIORITY` dedup ranking (sympla > sesc-sc > fcc-cultura-sc >
  ufsc-secarte > floripa-com > curated > manual > instagram) collapsed to
  `['gemini-search', 'curated', 'manual']` — same reasoning (automated/live sources
  outrank the hand-typed curated list; manual only loses a tie-break on collision).
- `categorize.js`/`categorizeActivity.js` (keyword-based category classifiers) were
  deleted alongside the scrapers — Gemini classifies `category`/`kind` itself as part
  of its structured response, so there's no separate classification pass anymore.
- The Instagram-handles watchlist feature (UI + `/api/instagram-handles` routes) was
  removed in the same pass, since `instagram.js` was its only consumer.

## City picker: IBGE API

`servicodados.ibge.gov.br/api/v1/localidades/estados` and `.../estados/{id}/municipios`
— Brazil's official geography API. Confirmed via `curl -D -`:
`Access-Control-Allow-Origin: *` is set, so **the frontend can call it directly**, no
backend proxy needed. No auth, no rate limit encountered, always up to date. It doesn't
carry population data, so "big cities" is handled by pinning each state's capital city
(a fixed, well-known list of 27) at the top of the city dropdown, with the rest of the
state's municipalities searchable below.
