#!/usr/bin/env bash
# Copies the newest nightly data snapshot to Google Drive, so the data survives losing the
# server. Run by cron as root (see setup-server.sh), after the 03:30 snapshot.
#
# Needs an rclone config with a remote called "gdrive" at /opt/orbit/rclone.conf
# (docs/DEPLOYMENT.md § Backups). Without it this does nothing.
#
#   KEEP_DAYS   how long copies stay on Drive (default 30)
set -euo pipefail

CONF=/opt/orbit/rclone.conf
DEST=gdrive:orbit-backups
KEEP_DAYS="${KEEP_DAYS:-30}"
LOG=/var/log/orbit-offsite.log

log() { echo "$(date '+%F %T') $*" >> "$LOG"; }

[ -f "$CONF" ] || { log "skipped: no $CONF"; exit 0; }

latest=$(ls -1t /opt/orbit/snapshots/data-*.tar.gz 2>/dev/null | head -1 || true)
[ -n "$latest" ] || { log "skipped: no snapshot yet"; exit 0; }

if rclone --config "$CONF" copy "$latest" "$DEST" >> "$LOG" 2>&1; then
  log "uploaded $(basename "$latest") ($(du -h "$latest" | cut -f1))"
else
  log "FAILED to upload $(basename "$latest")"
  exit 1
fi

rclone --config "$CONF" delete --min-age "${KEEP_DAYS}d" "$DEST" >> "$LOG" 2>&1 \
  || log "could not prune copies older than ${KEEP_DAYS} days"
