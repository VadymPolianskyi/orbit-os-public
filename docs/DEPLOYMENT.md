# Deploying Orbit OS to orbitos.live

Everything runs on one Hetzner server (`<server-name>`, <server-ip>, Helsinki).
GitHub Actions builds it and ships it on every push to `main`, the same way Contrato
Seguro's backend is deployed. The difference is that Orbit's frontends live on the
server too, behind one login, instead of on Vercel. Why:

- Orbit has no user accounts of its own. A login in front of everything is the only
  thing standing between the internet and your health and finance data.
- The frontend bundles contain personal data (the finance migrations hardcode card limits,
  tax history and caixinha amounts). Vercel's free plan can't password-protect a production
  domain, so the code itself would be public.
- Saúde and Event Scout call `/api` on their own origin. Caddy proxies that exactly like
  the Vite dev server does locally, so no code had to change.

## How it fits together

```
             ┌──────────────────────── Hetzner VPS ─────────────────────────┐
 browser ──► │ Caddy :443 (HTTPS, Let's Encrypt)                              │
             │   ├─ every request ──► tinyauth (login, one cookie for        │
             │   │                     *.orbitos.live)                        │
             │   ├─ orbitos.live            hub          + /api → events-api  │
             │   ├─ finance.orbitos.live    Finança      + /__backups → backup-server
             │   ├─ investments.orbitos.live              + /__backup  → backup-server
             │   ├─ fitness.orbitos.live    Fitness      + /api → fitness-sync│
             │   ├─ goals.orbitos.live      Goals                             │
             │   ├─ saude.orbitos.live      Saúde        + /api → saude-api   │
             │   ├─ events.orbitos.live     Event Scout  + /api → events-api  │
             │   └─ auth.orbitos.live       login page (login-page/) + tinyauth│
             │                                                                │
             │ /opt/orbit/app   code + built sites (replaced on every deploy) │
             │ /opt/orbit/data  your data (never touched by a deploy)         │
             │ /opt/orbit/.env  secrets (written by the deploy from GitHub)   │
             └────────────────────────────────────────────────────────────────┘
 iPhone Shortcut ──► fitness.orbitos.live/api/workouts/webhook  (no login; X-Webhook-Secret)
```

| Piece | Where |
|---|---|
| Stack definition | `deploy/docker-compose.yml` |
| Routing, HTTPS, login gate | `deploy/Caddyfile` |
| Disk backups for Finance + Investments | `deploy/backup-server/` (reuses each app's own middleware) |
| Encrypted backups to Google Drive | `drive-backup/` |
| Server preparation (once) | `deploy/setup-server.sh` |
| Deploy pipeline | `.github/workflows/deploy.yml` (runs after `ci.yml` passes) |
| Production env template | `deploy/.env.example` |

What each deploy does: builds the 7 frontends and the login page with production URLs →
rsyncs the repo and the built `sites/` to `/opt/orbit/app` → writes `/opt/orbit/.env` from
GitHub secrets → checks the new Caddyfile loads (`caddy validate`; the deploy stops here if
not, before Caddy is restarted) → pulls the current Caddy, tinyauth and Node images →
`docker compose up -d` → checks that the login page
answers, is Orbit's own, and that the hub refuses anonymous visitors.

---

## One-time setup

Do these in order. Steps 1–3 can be done right away; DNS takes a few minutes to an hour.

### 1. DNS at GoDaddy

GoDaddy → My Products → **orbitos.live** → **DNS** → Manage DNS.

1. Delete the default **A** record for `@` (GoDaddy's "Parked" one) and the default
   **CNAME** for `www`, if they exist.
2. Add these records (TTL: 600 seconds, or the lowest offered):

| Type | Name | Value |
|---|---|---|
| A | `@` | `<server-ip>` |
| A | `*` | `<server-ip>` |
| AAAA | `@` | `2a01:4f9:c018:1c2::1` |
| AAAA | `*` | `2a01:4f9:c018:1c2::1` |

The `*` (wildcard) records cover every subdomain: finance, saude, auth, www and so on.
Hetzner shows the IPv6 block as `2a01:4f9:c018:1c2::/64`, and `::1` is the server's
address in it.

Check from your Mac (repeat until both answer):
```bash
dig +short orbitos.live finance.orbitos.live
```

### 2. Get into the server

The server must accept your SSH key. If you added a key when creating the server, this
already works:
```bash
ssh root@<server-ip>
```
If you get `Permission denied`, open the server in the Hetzner Console → **Rescue** →
**Reset root password**, then copy your key in with that password:
```bash
ssh-copy-id -i ~/.ssh/id_ed25519.pub root@<server-ip>
```

Hetzner Backups (+20% of the server price) are optional: Orbit copies the data to your
Google Drive instead, see § Backups and restore.

### 3. Prepare the server

```bash
scp deploy/setup-server.sh root@<server-ip>:
```
```bash
ssh root@<server-ip> 'bash setup-server.sh'
```
It installs Docker and adds swap, creates the `deploy` user that GitHub logs in as,
opens only ports 22/80/443, turns off SSH passwords, and creates `/opt/orbit` with a
nightly snapshot of the data folder. It's safe to run again.

### 4. A deploy key for GitHub Actions

A separate key that only GitHub uses, so it never needs your personal key:
```bash
ssh-keygen -t ed25519 -N "" -C "github-actions-orbit" -f ~/.ssh/orbit_deploy
```
```bash
ssh root@<server-ip> "cat >> /home/deploy/.ssh/authorized_keys" < ~/.ssh/orbit_deploy.pub
```
```bash
ssh -i ~/.ssh/orbit_deploy deploy@<server-ip> 'docker ps'
```
The last command should print an empty container list.

### 5. Logins for you and your wife

On the server, once per person (it asks for a username and password, and prints
`username:hash`):
```bash
ssh root@<server-ip>
```
```bash
docker run --rm -it ghcr.io/tinyauthapp/tinyauth:v5 user create --interactive
```
Answer **no** to "format for Docker". Join the two results with a comma, with no spaces:
`vadym:$2a$10$...,wife:$2a$10$...`. That's the `AUTH_USERS` secret.

### 6. GitHub secrets

GitHub → **orbit-os** → Settings → **Environments** → **New environment** →
`production` → add these **environment secrets**:

| Secret | Value |
|---|---|
| `VPS_HOST` | `<server-ip>` |
| `VPS_USER` | `deploy` |
| `VPS_SSH_KEY` | the whole private key: `cat ~/.ssh/orbit_deploy` (including the BEGIN/END lines) |
| `VPS_KNOWN_HOSTS` | the server's SSH host key, so the deploy can tell the real server from an impostor (command below). Without it the deploy trusts whatever answers, and says so in its log |
| `ACME_EMAIL` | your email, used by Let's Encrypt for certificate expiry notices |
| `AUTH_USERS` | from step 5 |
| `WEBHOOK_SECRET` | `openssl rand -hex 32` (it also goes into the iPhone Shortcut) |
| `GEMINI_API_KEY` | the value from `event-scout/server/.env` |
| `ANTHROPIC_API_KEY` | from `event-scout/server/.env` (optional: AI event notes) |
| `OPENAI_API_KEY` | from your OpenAI project (optional: the apps' AI helpers and the second event search) |
| `ORBIT_PEOPLE` | who is who in the shared apps: `vadym\|Vadym Polianskyi\|vadym,<his Google email>\|en;joyce\|Joyce Example\|<her Google email>\|pt` — each person's tinyauth usernames and Google emails after the second `\|`, comma-separated, then (optional) the language they start in, `en` or `pt` (default `en`; their own EN/PT switch overrides it and is saved in `/opt/orbit/data/sync/prefs/`). A login missing here gets 403 from the apps' data (the login page still lets them in) |

For `VPS_KNOWN_HOSTS`, copy the key your Mac already trusts from connecting before:
```bash
ssh-keygen -F <server-ip> | grep -v '^#'
```
It must be the same address as `VPS_HOST`. If the server is ever rebuilt its key changes and the
deploy stops at the SSH step until you update the secret.

The domain defaults to `orbitos.live`. To change it, add an environment **variable**
`DOMAIN`. Two more optional variables: `AI_MONTHLY_BUDGET_USD` (what `ai-server` may spend at OpenAI
per month, default 3) and `OPENAI_MODEL`.

Optional but recommended: in the same environment, turn on **Required reviewers** (you),
so a deploy waits for your click.

### 7. First deploy

GitHub → **Actions** → **Deploy** → **Run workflow** (branch `main`). After that it runs
by itself whenever CI passes on `main`.

The first run takes longer: Docker pulls its images, and Caddy requests certificates for
the 9 hostnames. DNS from step 1 must resolve by then, or Let's Encrypt can't issue them.
When it's green, open <https://orbitos.live>. You land on the Orbit OS login page.

---

## Moving your data

The server starts empty. Nothing is copied automatically.

### Server-side apps (Saúde, Event Scout, Fitness sync)

Copy the files into `/opt/orbit/data/<app>` with that app's container stopped, then
give them to uid 1000 (the `node` user inside the containers):

```bash
ssh deploy@<server-ip> 'cd /opt/orbit/app/deploy && docker compose --env-file ../../.env stop saude-api events-api'
```
```bash
rsync -av saude/server/data.json saude/server/photos saude/server/documents saude/server/backups root@<server-ip>:/opt/orbit/data/saude/
```
```bash
rsync -av event-scout/server/data.json event-scout/server/image-cache root@<server-ip>:/opt/orbit/data/events/
```
```bash
ssh root@<server-ip> 'chown -R 1000:1000 /opt/orbit/data/saude /opt/orbit/data/events'
```
```bash
ssh deploy@<server-ip> 'cd /opt/orbit/app/deploy && docker compose --env-file ../../.env start saude-api events-api'
```

Saúde's server keeps the `server/data.json` layout (photos and documents next to it), so
the folder copies over as is. Fitness sync's `data.json` only holds workouts not yet
imported, so there's nothing to move.

### Finança, Investments, Fitness, Goals (sync-server)

Their data lives in `sync-server` (root `CLAUDE.md` § Accounts and sync): Finança and
Investments shared, Fitness and Goals per person. Locally, `./run-all.sh` starts the sync
server as Vadym. This move is done: the data is in `/opt/orbit/data/sync`, and every app now
has `allowAdopt: false`. Should it ever be needed again, set `allowAdopt: import.meta.env.DEV`
temporarily, **close every other browser and tab first** (including the desktop app's built-in
browser), stop the sync server and empty `sync-server/data/docs/` so the real browser is the
only and first one to connect, compare the result with the disk backups
(`~/.financa-backups`, `investment-tracker/backups/`), then copy the documents to the server:
```bash
ssh deploy@<server-ip> 'cd /opt/orbit/app/deploy && docker compose --env-file ../../.env stop sync-server'
```
```bash
rsync -av sync-server/data/docs root@<server-ip>:/opt/orbit/data/sync/
```
```bash
ssh root@<server-ip> 'chown -R 1000:1000 /opt/orbit/data/sync'
```
```bash
ssh deploy@<server-ip> 'cd /opt/orbit/app/deploy && docker compose --env-file ../../.env start sync-server'
```
Production never adopts: a browser that visited the sites earlier may hold sample data,
and the server's documents replace it on the next load. Joyce's Fitness and Goals start
empty the first time she signs in.

A bad save can be undone from `/opt/orbit/data/sync/history/<app>/<scope>/` (see
`sync-server/CLAUDE.md`).

Finance and Investments then save disk backups to the server automatically (green badge
in Finança's sidebar). To make the old disk history visible in the restore list too:
```bash
rsync -av ~/.financa-backups/ root@<server-ip>:/opt/orbit/data/backups/finance/
```
```bash
rsync -av investment-tracker/backups/ root@<server-ip>:/opt/orbit/data/backups/investment/
```
```bash
ssh root@<server-ip> 'chown -R 1000:1000 /opt/orbit/data/backups'
```

### iPhone workout Shortcut

In the Shortcut's "Get Contents of URL" step:
- URL: `https://fitness.orbitos.live/api/workouts/webhook` (it now works from anywhere,
  not just home Wi-Fi)
- Header `X-Webhook-Secret`: the `WEBHOOK_SECRET` value from step 6

### ChatGPT connector (mcp.orbitos.live)

Nothing to set up on the server: the wildcard DNS record covers `mcp.`, it uses the existing
`ORBIT_PEOPLE`, and its only state (OAuth clients, token hashes) lands in `/opt/orbit/data/mcp`.
Each person connects their own ChatGPT:

1. ChatGPT → Settings → Apps & Connectors → Advanced settings → turn on **Developer mode**.
2. Create a connector: URL `https://mcp.orbitos.live/mcp`, authentication **OAuth**.
3. Sign in to Orbit when asked, then **Allow** (untick "also allow changes" for read-only).

Only ChatGPT and Claude (and programs on your own computer) may register as a client. For another
assistant, set `OAUTH_REDIRECT_HOSTS` for `mcp-server` in `deploy/docker-compose.yml` to the full
comma-separated list of hosts; it replaces the default list.

To cut a connection off: delete the connector in ChatGPT, or remove its client and tokens from
`/opt/orbit/data/mcp/oauth.json` and restart `mcp-server`. See `mcp-server/CLAUDE.md`.

---

### AI helpers (ai-server)

Add the `OPENAI_API_KEY` secret (step 6) and run Deploy. Set a monthly limit for the project at
platform.openai.com as well, as a second lock next to Orbit's own. Spending so far is at the foot of
each AI page; the totals and saved reviews are in `/opt/orbit/data/ai`. See `ai-server/CLAUDE.md`.

---

## Day to day

- **Ship a change:** push or merge to `main`. CI runs, then Deploy.
- **Logs:**
  ```bash
  ssh deploy@<server-ip>
  ```
  ```bash
  cd /opt/orbit/app/deploy && docker compose --env-file ../../.env logs -f --tail 100 saude-api
  ```
  Services: `caddy`, `tinyauth`, `saude-api`, `events-api`, `fitness-sync`, `sync-server`, `mcp-server`, `ai-server`, `drive-backup`, `backup-server`.
- **Status:** `docker compose --env-file ../../.env ps` (same folder).
- **Restart one service:** `docker compose --env-file ../../.env restart saude-api`.
- **Roll back:** `git revert` the bad commit and push. Deploy ships the reverted state.
- **Change a secret:** edit it in GitHub, then Actions → Deploy → Run workflow.
- **Add a login:** run step 5 again, append `,name:hash` to `AUTH_USERS`, redeploy.

## Backups and restore

Hetzner Backups are optional (+20% of the server price); the setup below doesn't need them.

1. **Nightly snapshot** of `/opt/orbit/data` at 03:30 to `/opt/orbit/snapshots`, 14 kept.
   It's on the same disk, so it guards against mistakes, not against losing the server.
2. **Google Drive** (`drive-backup`): an encrypted copy of everything, on the schedule and with the
   retention you choose in Orbit → your picture → **Settings**. Set it up once, see below.
3. **Each app's own backups:** Finança and Investments keep disk copies under
   `/opt/orbit/data/backups`, Saúde under `/opt/orbit/data/saude/backups`, plus every
   app's export/import in its Settings.

### Connecting Google Drive

It uses the same Google client as the login. In Google Cloud, project **OrbitOS**
(`orbitos-517920`):

1. **APIs & Services → Library**: enable **Google Drive API**.
2. **Google Auth Platform → Clients →** the Orbit client: add the authorised redirect URI
   `https://orbitos.live/__drive/callback`.
3. **Google Auth Platform → Data access → Add or remove scopes**: tick `.../auth/drive.file`,
   **Update**, then **Save** at the bottom of the page. Reload to see that it stayed. A published app
   that asks for a permission not saved here can get a bare "500. That's an error" page from Google.
4. **Google Auth Platform → Audience**: **Publish app** ("In production"). In "Testing" Google ends
   the connection after 7 days. Orbit asks only for `drive.file` (its own files and the folder you
   pick), which needs no Google review, and `GOOGLE_ALLOWED_EMAILS` still decides who can sign in to
   Orbit. "Your app requires verification" is about showing the app's name and logo at sign-in:
   leave it, and never take the login off `orbitos.live` for it.

Changes there can take from a few minutes to a few hours to work.

Then in Orbit → **Settings → Google Drive backup**: connect, save the **recovery key** in your
password manager, choose the folder, and press **Back up now**. Press **Test restore** on the copy
when it is done: it downloads, decrypts and reads the whole file.

### Restoring from Google Drive

You need the file from Drive, the recovery key and `rclone` (`brew install rclone`), not the server.
Download the `orbit-….tar.gz.bin` file into an empty folder, here `~/orbit-drive`. Then, typing the
two values from the recovery key when asked (nothing shows while you type):
```bash
read -rs "P?Password: "; echo; read -rs "S?Salt: "; echo
```
```bash
rclone copy :crypt: ~/orbit-restored --crypt-remote ~/orbit-drive --crypt-filename-encryption off --crypt-directory-name-encryption=false --crypt-password "$(rclone obscure "$P")" --crypt-password2 "$(rclone obscure "$S")"
```
`~/orbit-restored` now has the `.tar.gz`, with one folder per app (`sync/`, `saude/`, …). Copy it to
the server:
```bash
scp ~/orbit-restored/orbit-*.tar.gz root@<server-ip>:/opt/orbit/snapshots/
```
Its folders sit at the top level, so unpack it into `/opt/orbit/data`. Example for Saúde, on the
server, with `saude-api` stopped as below:
```bash
tar -xzf /opt/orbit/snapshots/orbit-<date>.tar.gz -C /opt/orbit/data saude && chown -R 1000:1000 /opt/orbit/data/saude
```

### Restoring a nightly snapshot

Example: Saúde.
```bash
ssh root@<server-ip>
```
```bash
cd /opt/orbit/app/deploy && docker compose --env-file ../../.env stop saude-api
```
```bash
tar -xzf /opt/orbit/snapshots/data-2026-12-20.tar.gz -C /opt/orbit data/saude && chown -R 1000:1000 /opt/orbit/data/saude
```
```bash
docker compose --env-file ../../.env start saude-api
```

## Google sign-in

On. The login page shows "Entrar com Google" above the username form, and only the
addresses in `GOOGLE_ALLOWED_EMAILS` get in. The OAuth client is in Google Cloud project
**OrbitOS** (`orbitos-517920`), with the consent screen published (see § Connecting Google Drive).

- Redirect URIs on the OAuth client: `https://auth.orbitos.live/api/oauth/callback/google` (login)
  and `https://orbitos.live/__drive/callback` (Drive backup).
- Environment secrets: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_ALLOWED_EMAILS`
  (comma-separated, no spaces). The deploy refuses to start without all three, because an
  empty allow-list would let any Google account in.
- To let someone else in: add their address to `GOOGLE_ALLOWED_EMAILS`, then re-run the Deploy workflow.

## Troubleshooting

| Symptom | Likely cause |
|---|---|
| Browser warns about the certificate | DNS didn't resolve when Caddy started. Check `dig`, then `docker compose restart caddy`. Let's Encrypt allows only a few failed attempts per hour, so wait a bit before retrying |
| Login page loops back to itself | Cookie problem: open `https://auth.orbitos.live` directly and log in there once |
| An app inside the hub shows the login page | Its session expired: log in again at the top level (reload the hub) |
| After signing in you stay on `auth.orbitos.live` | That's tinyauth's own page, so Orbit's isn't being served: check `sites/auth` exists on the server and the `auth.` block in the Caddyfile |
| 502 on an `/api` call | That container is down or restarting: `docker compose ps`, then `logs <service>` |
| Login service keeps restarting, `invalid user format` in its logs | `AUTH_USERS` must be `name:hash` pairs joined by commas (`vadym:$2a$10$…,wife:$2a$10$…`); a bare hash is rejected. Make a pair with `docker run --rm ghcr.io/tinyauthapp/tinyauth:v5 user create --username NAME --password PASS` |
| Google says `redirect_uri_mismatch` when connecting Drive | The redirect URI is missing from the OAuth client: § Connecting Google Drive, step 2 |
| Google shows "500. That's an error" when connecting Drive | Most likely `drive.file` isn't saved under Data access: § Connecting Google Drive, step 3. If it is, wait: the change may not have reached all of Google yet |
| Drive has to be connected again every week | The Google project is still in "Testing": § Connecting Google Drive, step 4 |
| Finança's sidebar shows "Backup inativo" | `backup-server` is down, or the site isn't reached at `finance.orbitos.live` (the backup server trusts only that hostname) |
| Saúde says Gemini is not configured | `GEMINI_API_KEY` secret missing; add it and redeploy |
| Deploy fails at "Set up SSH" or rsync | `VPS_SSH_KEY` is not the full private key, or its `.pub` isn't in `/home/deploy/.ssh/authorized_keys` |
| Server feels slow during a deploy | It has 1 GB of RAM. Image builds use the swap. Upgrade the server size in the Hetzner Console if it becomes a habit |
