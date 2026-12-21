# Orbit

A single dashboard that ties together the three other apps in this repo —
**Habit Tracker**, **Finança**, and **Event Scout** — so you can see what matters from
all three in one place, and open any of them without leaving the tab.

## Quick start

Orbit embeds the other three apps live via iframe, so all of them need to be
running too:

```bash
# Terminal 1 — habit tracker
cd ../tracker && npm start                              # → http://localhost:8743

# Terminal 2 — finance tracker
cd ../finance-tracker && PORT=5174 npm run dev           # → http://localhost:5174

# Terminal 3 — event scout backend
cd ../event-scout/server && PORT=8745 npm start          # → http://localhost:8745

# Terminal 4 — event scout frontend
cd ../event-scout && PORT=5175 BACKEND_PORT=8745 npm run dev  # → http://localhost:5175

# Terminal 5 — Orbit itself
PORT=5176 npm run dev                                    # → http://localhost:5176
```

Or via the repo-level `.claude/launch.json` configs (all five, by name).

## How it works

- **Painel** (dashboard) — rule-based insight cards built from all three apps' real
  data: habits due today, current streaks, this month's budget and overdue bills,
  upcoming saved events — plus a couple of things that only make sense cross-app, like
  matching your saved events against a "Lazer"-ish finance category's remaining budget,
  or flagging overdue bills before an upcoming event. No AI/LLM involved — it's plain
  logic over the same data you'd see in each app, just read together.
- **Hábitos / Finança / Eventos** tabs — each app's real dev server, embedded live via
  iframe. Not a copy or a summary — the actual running app, so anything you do there
  (mark a habit, add an expense, save an event) is the real thing.
- Each tab is a real route (`/`, `/habits`, `/finance`, `/events`), so refreshing the
  page keeps you where you were instead of bouncing back to the dashboard.

### How the data gets here

- **Habit Tracker** and **Event Scout** both have their own backend — Orbit just
  `fetch()`s their APIs directly (`GET /api/data`, `GET /api/events` /
  `/api/my-events`). Habit Tracker's server needed a small change (added `cors`) since
  it previously only expected same-origin requests from its own frontend.
- **Finança** has no backend at all (localStorage only, by design) — its data can't be
  fetched cross-origin from a different port. Instead, a small `ParentBridge` component
  was added to finance-tracker that posts a summary of the current month to
  `window.parent` via `postMessage` whenever it's embedded and its data changes. Its
  iframe stays mounted (off-screen when not the active tab) specifically so this keeps
  flowing even while you're looking at the dashboard or another app.

### Theme + route sync

Each app runs on its own port, so `localStorage` isn't shared between them — Orbit
is the source of truth while apps are embedded: toggling the theme here broadcasts
`orbit:theme` to every iframe via `postMessage`, and each app also persists its own
copy so it still remembers the last theme when opened standalone in its own tab.
Embedded apps that have their own client-side routes (like Finança) post
`orbit:route` on navigation; Orbit remembers each app's last path so reconstructing
its iframe after a refresh reopens it where you left off, not at its root.

## Stack

Vite + React + TypeScript + Tailwind + React Router — no backend of its own; it's a
pure aggregator over the other three apps' existing data.
