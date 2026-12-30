# sync-server — the household's data for Finança, Investments, Fitness and Goals

Express, port **8749**. Overview and the client side: root `CLAUDE.md` § Accounts and sync.

```bash
npm run dev    # DEV_USER=vadym node server.js → http://127.0.0.1:8749 (run-all.sh does this)
npm test       # vitest + supertest against a temp DATA_DIR
```

## Data
`DATA_DIR` (default `./data`, gitignored; `/data` → `/opt/orbit/data/sync` in production):
- `docs/<app>/<scope>.json`: `{ rev, updatedAt, updatedBy, data }`, written atomically
  (temp file + rename).
- `history/<app>/<scope>/<rev>.json`: the last `HISTORY_KEEP` (30) revisions, for the
  clients' three-way merge and for recovery by hand.
- `files/finance/<id>.<ext>`: photos and PDFs of Finança's big plans; `files/fitness/<person>/` (progress
  photos) and `files/goals/<person>/` (attached files) are one person's (`fileStore.js`); `.trash/` keeps deleted
  ones 30 days, still served, then purges those the document no longer mentions.
- `prefs/<person id>.json`: that person's own settings, today only `{ "lang": "en" | "pt" }`.

| App | Scope | Who may read | Who may write |
|---|---|---|---|
| `finance` | `shared` | everyone | everyone |
| `investment` | `shared` | everyone | everyone |
| `fitness` | `<person id>` | everyone (the view-only switch) | that person only |
| `goals` | `<person id>` | that person only | that person only |

## API (all under `/__sync`)
- `GET /me` → `{ id, name, lang, people: [{id, name}] }`. `lang` is the person's own choice
  (`prefs/`), else their `ORBIT_PEOPLE` default, else `en`.
- `PUT /prefs` `{ lang }` → saves the asker's language (`en` | `pt`; anything else 400). Every
  app's switch calls it (`src/i18n/lang.ts`), so the choice follows the person to every device.
- `GET /docs/:app/:scope[?since=rev]` → the document, `{rev, unchanged: true}` when `since`
  is current, or 404 `{rev: 0}`.
- `GET /docs/:app/:scope/rev/:rev` → one revision from history.
- `PUT /docs/:app/:scope` `{ baseRev, data, force? }` → `{ rev }`. 409 `stale` (with the
  current document) when `baseRev` is not current; 409 `shrunk` (`{shrink: {key, before,
  after}}`) when a list of ≥ 20 items, at any depth up to 3, would lose more than half,
  unless `force`.
  A top-level key (a store) missing from `data` is kept as it is: a tab opened before that store existed
  saves without it. A save that changes nothing makes no revision.
- `POST /files/<app>` (finance, fitness, goals; raw bytes, ≤ 15 MB, goals 25) → 201 `{id, mime, size}`; the type comes from the bytes
  (JPEG, PNG, WebP, GIF, PDF; never SVG/HTML, else 415; goals takes
  anything, and what isn't one of those is only ever sent as a download). `GET` / `DELETE /files/<app>/:id`.
  In a per-person app the owner is **who is asking**, never part of the address: another person's id is a
  404, in Fitness too, although its document can be viewed.
- `GET /health`.

## Identity
`ORBIT_PEOPLE` = `id|Full Name|login1,login2|lang;…` (`lang` optional: `en`/`pt`, the language
the person starts in until they pick one; the local default is Vadym `en`, Joyce `pt`; logins: tinyauth usernames, Google emails;
case-insensitive; duplicates rejected at start). The person comes from `Remote-User`, then
`Remote-Email`, and those headers are believed only from `TRUSTED_PROXIES` (Caddy's
address; loopback by default). Unknown person → 403. `DEV_USER` (loopback only, and only when the
request names a local host, see `localRequest.js`) makes every
request that person, and `X-Orbit-Dev-User` picks another one; never set it in production.

Restoring a document by hand: copy a file from `history/` over `docs/<app>/<scope>.json`
**with a higher `rev`** than the current one, so every client takes it as new.
