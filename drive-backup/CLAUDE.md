# drive-backup — encrypted backups to the owner's Google Drive (port 8753)

The API behind the hub's Settings page (`hub/src/components/settings/`), at `/__drive`.

```bash
npm run dev:fake   # a pretend Google + 150 MB of made-up data in ./data-fake: try the whole page
npm run dev        # the real thing; needs GOOGLE_CLIENT_ID/SECRET in .env
npm test           # needs rclone (brew install rclone): encrypts, uploads and opens real files
```

## What a backup is

`runner.js`, one job at a time: **pack** (`tar` of every folder in `SOURCE_DIR`, gzip, to `WORK_DIR`)
→ **upload** (`rclone` through its `crypt` format: encrypted here, before it leaves) → **check**
(`cryptcheck` compares checksums with what Drive stored) → **clean up** old copies. The packed file is
deleted whatever happens, and leftovers of a cut-off run are deleted at start.

- Never packed (`NEVER`): this service's own folder (it holds the key) and Caddy's certificates. The
  owner may leave out only `OPTIONAL` (`backups`, `events`). Any other folder always goes in.
- Fitness progress photos and Goals attached files are in `sync/files/`. Old ones are only in a browser
  until they are moved (root CLAUDE.md § Accounts and sync); the settings page says so (`plan.oldFiles`).
- A file that can't be read fails the run (GNU tar's exit code 2). One that changed while being read
  (1) is fine: every app replaces its files whole.
- Old copies are removed only after a good run, only files named by `retention.js`, and only if the
  new one shows up in the list. `keepAtLeast` newest and the last copy of each of `keepMonthly`
  months survive `keepDays`. rclone moves them to Drive's bin.
- **Test restore** downloads, decrypts and reads the whole archive, and compares its SHA-256.
- A failed run is retried after 10, 30 and 120 minutes, except when only the person can fix it.
- `scheduleFrom` is what the next run counts from: a run missed while the server was off happens at
  start, once.

## Google

`google.js` asks only for `drive.file`: files Orbit made and folders picked for it. Choosing an
existing folder goes through Google's own window (`trigger_onepick` on the sign-in address, the
folder comes back as `picked_file_ids`). Google documents that for desktop and mobile clients only,
so the page also offers a new folder by name and the folders Orbit can already see. Whatever the
way, a folder is used only after a test file could be written to it (`probe`). In a Google project
still in "Testing" the connection ends after 7 days (`RECONNECT`).

## Keep these true

- Only the owner: `Remote-User` believed only from `TRUSTED_PROXIES`, then `BACKUP_OWNER`. Changes
  need the hub's own `Origin`. The sign-in's `state` is random, used once, and lasts 15 minutes.
- No answer holds the Google token. The recovery key only leaves through `POST /__drive/key`.
- The key is made once and never replaced, also after disconnecting: older copies open only with it.
  An unreadable `state.json` stops the service rather than making a new key.
- Secrets reach rclone through its environment, never the command line or a config file.
- Restoring needs only rclone and the key, not this code: `docs/DEPLOYMENT.md` § Restoring from
  Google Drive. The test "opens again with nothing but rclone and the two keys" runs that command.
