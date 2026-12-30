# Orbit OS

A personal dashboard suite: seven independent single-page apps plus three small
Express servers, tied together by **Orbit Hub**, a shell that embeds every app as
an iframe and turns what they report into cross-app insight cards.

There is no shared backend and no shared database. Each app owns its own storage.
Apps talk to each other only through `window.postMessage`, which the hub relays
after checking the origin. The hub reads event-scout's HTTP API directly.

## Apps

| App | Directory | Port | Stack | Data lives in |
|---|---|---|---|---|
| **Orbit Hub**: shell, nav, insight cards | `hub/` | 5176 | Vite, React, TS, Tailwind, React Router | none (pure aggregator) |
| **Finança**: budget and finance (PT-BR) | `finance-tracker/` | 5174 | Vite, React 18, TS, Tailwind, Zustand, Recharts | browser `localStorage` (+ disk backups via a Vite plugin) |
| **Investments**: portfolio and transactions | `investment-tracker/` | 5177 | Vite, React, TS, Tailwind, Zustand | browser `localStorage` (+ disk backups via a Vite plugin) |
| **Fitness**: food, workouts, body, supplements | `fitness-tracker/` | 5178 | Vite, React, TS, Tailwind, Zustand | browser `localStorage`, synced; photos on `sync-server` |
| ↳ Apple Health sync server | `fitness-tracker/server/` | 8747 | Express | `data.json` (gitignored) |
| **Goals**: roadmap and habits | `goals-tracker/` | 5179 | Vite, React, TS, Tailwind, Zustand | browser `localStorage` |
| **Saúde**: medicine cabinet and medical records | `saude/` | 5180 | Vite, React, TS, Tailwind, Zustand | its server |
| ↳ Saúde API | `saude/server/` | 8748 | Express, Gemini | `data.json`, `photos/`, `documents/`, `backups/` (all gitignored) |
| **Event Scout**: local event discovery | `event-scout/` | 5175 | Vite, React, TS | its server |
| ↳ Event Scout API | `event-scout/server/` | 8745 | Express, Gemini | `data.json` (gitignored) |

`ai-server/` (port 8752) backs the apps' AI helpers with OpenAI, under a monthly spending cap.
`drive-backup/` (port 8753) copies all the data, encrypted, to the owner's Google Drive (hub → Settings).

`tracker.retired/` is the old habit tracker, replaced by `goals-tracker`. It is kept
only as a rollback reference and is not part of the running suite.

## Getting started

Requirements: Node.js 24 (see `.nvmrc`) and npm.

```bash
# 1. Install dependencies (each package has its own package.json and lockfile)
for d in hub finance-tracker investment-tracker fitness-tracker fitness-tracker/server \
         goals-tracker event-scout event-scout/server saude saude/server sync-server mcp-server ai-server drive-backup; do
  (cd "$d" && npm ci)
done

# 2. Configure secrets (optional; the apps run without them)
cp event-scout/server/.env.example     event-scout/server/.env      # GEMINI_API_KEY, ANTHROPIC_API_KEY
cp fitness-tracker/server/.env.example fitness-tracker/server/.env  # WEBHOOK_SECRET
cp saude/server/.env.example           saude/server/.env            # falls back to event-scout's key
cp ai-server/.env.example              ai-server/.env               # OPENAI_API_KEY

# 3. Start every service
./run-all.sh
```

Then open <http://localhost:5176>. Logs go to `.run-logs/<service>.log`.

Every Vite config uses `strictPort: true`, so a busy port fails loudly instead of
moving an app onto another app's port.

## Testing

```bash
./test-all.sh              # test, typecheck, lint and build for every package
./test-all.sh hub saude    # only packages whose name contains a filter
```

Tests use vitest and run with `TZ=America/Sao_Paulo`. The same gates run in GitHub
Actions on every push to `main` and on every pull request
(`.github/workflows/ci.yml`), one job per package.

## Configuration

### Server env vars (`*/server/.env`)

| Variable | Used by | Purpose |
|---|---|---|
| `PORT` | all servers | listen port |
| `HOST` | event-scout, saude | listen address (default `127.0.0.1`) |
| `DATA_FILE` | all servers | path of the JSON data file |
| `ALLOWED_ORIGINS` | all servers | CORS allowlist |
| `GEMINI_API_KEY`, `GEMINI_MODEL`, `GEMINI_IMAGE_MODEL` | event-scout, saude | AI search, classification, images |
| `OPENAI_API_KEY`, `OPENAI_MODEL`, `AI_MONTHLY_BUDGET_USD`, `AI_DAILY_LIMIT` | ai-server | AI helpers in the apps, and their spending caps |
| `GEMINI_ENV_FALLBACK` | saude | another `.env` to read the Gemini key from |
| `ANTHROPIC_API_KEY` | event-scout | AI event notes |
| `WEBHOOK_SECRET` | fitness | shared secret for the iOS Shortcut webhook |
| `IMAGE_CACHE_DIR`, `ILLUSTRATION_DAILY_CAP` | event-scout | AI illustration cache and daily cap |
| `BACKUP_DIR` / `FINANCA_BACKUP_DIR` | investment / finance dev servers | where disk backups go |

### Frontend build vars (Vite, `VITE_*`)

The hub finds the other apps through these, with `localhost` defaults:

`VITE_FINANCE_URL`, `VITE_INVESTMENT_URL`, `VITE_FITNESS_URL`, `VITE_GOALS_URL`,
`VITE_SAUDE_URL`, `VITE_EVENTS_APP_URL`, `VITE_EVENTS_API_URL`.

Each embedded app reads `VITE_HUB_ORIGIN` so that it posts only to the hub.
Messages to any other origin are dropped on both sides. `hub/src/config.ts` is the
single source of the allowlist.

## Development lifecycle

Every change, in any app, follows the same path. `main` is production: a merge deploys it.

1. Branch from `main`: `feature/<name>` or `fix/<name>`. No direct commits to `main`.
2. Build the change with its tests; `./test-all.sh <app>` is green locally.
3. Open a pull request to `main`.
4. CI validates the PR: test, typecheck, lint and build for every package. All checks must pass.
5. The owner reviews and approves the PR and merges it.
6. The merge runs CI on `main`, and `deploy.yml` then deploys to orbitos.live.

```bash
git switch -c feature/my-change origin/main
./test-all.sh my-app
git push -u origin feature/my-change
gh pr create --base main --fill
gh pr checks --watch
```

## Deploying

Production runs at **orbitos.live** on one Hetzner server: Caddy (HTTPS) in front of
every app, one login (tinyauth) for all subdomains, and the three Express servers plus a
small backup server in Docker. GitHub Actions deploys after CI passes on `main`, i.e. after a
pull request is merged (see § Development lifecycle).

Setup, secrets, moving data, backups and troubleshooting: **[docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)**.
The stack itself is in `deploy/`.

## Repository layout

```
.
├── hub/                    Orbit Hub shell
├── finance-tracker/        Finança
├── investment-tracker/
├── fitness-tracker/        + server/ (Apple Health sync)
├── goals-tracker/
├── saude/                  + server/ (Saúde API)
├── event-scout/            + server/ (Event Scout API)
├── ai-server/              OpenAI for the apps, with a monthly cap
├── drive-backup/           encrypted backups to Google Drive (the hub's Settings page)
├── tracker.retired/        archived, not run
├── deploy/                 production stack: Compose, Caddy, backup server, server setup
├── docs/DEPLOYMENT.md      how to deploy and operate orbitos.live
├── run-all.sh              start every service
├── test-all.sh             run every quality gate
├── CLAUDE.md               architecture map and cross-app protocol (start here)
└── QA_REPORT.md            audit that the regression tests come from
```

`CLAUDE.md` at the root, and one in each app, documents the architecture in
detail: the postMessage protocol, which app owns which data, and the known gotchas.

## Data safety

Never commit real data or secrets. `.gitignore` excludes every `.env`, every
server's `data.json`, Saúde's photos, documents and backups, and the
investment-tracker backups. Only the `*.env.example` templates are tracked.
