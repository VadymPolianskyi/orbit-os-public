# Event Scout

Finds local events (sports, shows, theater, professional/tech, culture) *and*
activities (guided hikes/trails, painting/craft workshops, wine & food tastings, tours)
for Brazilian cities you care about — so you can browse everything happening or worth
doing nearby without checking five different sites.

## Quick start

```bash
# Terminal 1 — backend (scraping + storage)
cd server && npm install && PORT=8745 npm start   # → http://localhost:8745

# Terminal 2 — frontend
npm install && PORT=5175 BACKEND_PORT=8745 npm run dev   # → http://localhost:5175
```

Or via the repo-level `.claude/launch.json` configs `event-scout-api` + `event-scout`.

## How it works

1. **Pin cities** — Florianópolis is pinned by default. Add more via state → city
   (backed by Brazil's official IBGE API), with each state's capital offered as a
   one-click "big city" shortcut.
2. Click **Pesquisar eventos** — the backend fetches every registered source for each
   pinned city (Sympla nationally, including its tours/workshops/gastronomy
   categories; SESC-SC and the state culture agency FCC for Santa Catarina cities;
   floripa.com for Florianópolis specifically — a local events site that already
   aggregates venues like shopping malls, bars, and theaters, so "special places"
   posting their own programming get covered without one scraper per venue), parses
   them, and tags each result with a category *and* a **kind** — `evento` (one-time,
   scheduled) or `atividade` (bookable/experiential — not tied to a single showtime the
   same way). A recurring weekly slot with no parseable date in its title (e.g. "TODA
   QUINTA - ...") gets the next occurrence of that weekday computed automatically,
   so it doesn't silently disappear from every filtered view.
3. Three tabs, kept separate on purpose since they're different kinds of plans:
   - **Eventos** — concerts, theater, exhibitions, conferences, sports.
   - **Atividades** — passeios e trilhas (tours/hikes), oficinas e cursos (workshops),
     gastronomia (tastings/food & wine).
   - **Salvos** — anything you've saved from either tab, together.
4. **Filter** by category and by date range (hoje / 7 dias / próximo mês / próximos 3
   meses / todos) within each tab. Results are grouped by category, collapsed
   automatically past 6 per group (click to expand) so a category with dozens of
   results doesn't bury the rest.
5. Click the ♥ on any card to save it to **Salvos** — persisted independently of the
   live research cache, so it survives a re-run even if that item later drops out of
   the listing.
6. Click the calendar icon to **add it to Google Calendar** (opens a prefilled
   "quick add" tab — no Google account connection/OAuth needed).

A small **curated** list (`server/sources/curatedEvents.js`) fills in flagship events
whose real sources are currently blocked at the infrastructure level (e.g. Cloudflare's
bot-challenge page, or a ticketing site that's a pure client-rendered app with no
server content at any URL) — clearly labeled `source: "curated"` rather than pretending
to be automated. Update it by hand when something significant keeps getting missed.

See [SOURCES.md](./SOURCES.md) for the research behind each source, what was tried and
ruled out (Civitatis, GetYourGuide, Airbnb Experiences, Blueticket, ACATE — all
deliberately not auto-scraped, with reasons), and past fixes (Sympla's own frontend
redesign was quietly starving it down to ~4 events — now fixed by calling its real
JSON API directly, see SOURCES.md v7).

## AI event notes (optional)

Below each event card, an AI-generated note (in Ukrainian, short) explains what the
event is about and gives a personalized take on whether it's likely interesting for
you — based on your own history of marking events "fui" (went) vs "não tenho
interesse" (dismissed). Generated the first time a card is actually shown — not
upfront for every event a research run finds — then cached permanently per event.

Requires an Anthropic API key:

```bash
cp server/.env.example server/.env
# then edit server/.env and set ANTHROPIC_API_KEY=sk-ant-...
```

Without a key, the app works exactly the same — cards just show a small "recurso de
IA não configurado" note instead.

## Stack

Vite + React + TypeScript + Tailwind (frontend) · Express + Cheerio (backend, scrapes
each source server-side to avoid CORS and keep parsing logic off the client) · flat
`server/data.json` for storage, same pattern as the `tracker` app next door.
