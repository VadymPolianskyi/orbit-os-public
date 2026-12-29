#!/usr/bin/env bash
# Copies the newest nightly data snapshot to Google Drive, so the data survives losing the
# server. Run by cron as root (see setup-server.sh), after the 03:30 snapshot.
#
# Needs an rclone config at /opt/orbit/rclone.conf (docs/DEPLOYMENT.md § Backups). Without it
# this does nothing. The snapshot holds everything: health records, finances, access tokens. So
# it goes to "gdrive-crypt", an rclone crypt remote that encrypts on this server before the
# upload. While only the plain "gdrive" remote exists the copy still goes out, readable to
# anyone who gets into that Google account, and every run says so in the log.
#
#   KEEP_DAYS   how long copies stay on Drive (default 30)
set -euo pipefail

# The three paths can be overridden for the test (deploy/backup-server/offsite.test.ts).
CONF="${CONF:-/opt/orbit/rclone.conf}"
SNAPSHOTS="${SNAPSHOTS:-/opt/orbit/snapshots}"
KEEP_DAYS="${KEEP_DAYS:-30}"
LOG="${LOG:-/var/log/orbit-offsite.log}"

log() { echo "$(date '+%F %T') $*" >> "$LOG"; }

[ -f "$CONF" ] || { log "skipped: no $CONF"; exit 0; }

if rclone --config "$CONF" listremotes | grep -qx 'gdrive-crypt:'; then
  DEST=gdrive-crypt:
else
  DEST=gdrive:orbit-backups
  log "WARNING: uploading UNENCRYPTED. Set up gdrive-crypt (docs/DEPLOYMENT.md, Backups)"
fi

latest=$(ls -1t "$SNAPSHOTS"/data-*.tar.gz 2>/dev/null | head -1 || true)
[ -n "$latest" ] || { log "skipped: no snapshot yet"; exit 0; }

if rclone --config "$CONF" copy "$latest" "$DEST" >> "$LOG" 2>&1; then
  log "uploaded $(basename "$latest") ($(du -h "$latest" | cut -f1))"
else
  log "FAILED to upload $(basename "$latest")"
  exit 1
fi

rclone --config "$CONF" delete --min-age "${KEEP_DAYS}d" "$DEST" >> "$LOG" 2>&1 \
  || log "could not prune copies older than ${KEEP_DAYS} days"
