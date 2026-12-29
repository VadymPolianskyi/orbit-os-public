#!/usr/bin/env bash
# One-time preparation of a fresh Ubuntu 24.04 Hetzner server for Orbit OS.
# Run as root ON THE SERVER:
#
#   scp deploy/setup-server.sh root@<server-ip>:
#   ssh root@<server-ip> 'bash setup-server.sh'
#
# What it does (idempotent: safe to run again):
#   - updates the system, turns on automatic security updates
#   - adds 2 GB of swap (the server has 1 GB of RAM; Docker builds need headroom)
#   - installs Docker Engine + the Compose plugin from Docker's own apt repository
#   - creates the "deploy" user that GitHub Actions logs in as (same SSH keys as root)
#   - firewall: only SSH, HTTP and HTTPS are open
#   - disables SSH password logins
#   - creates /opt/orbit/{app,data} and a nightly snapshot of the data folder
#   - installs rclone and a daily copy of that snapshot to Google Drive (offsite-backup.sh)
set -euo pipefail

[ "$(id -u)" -eq 0 ] || { echo "Run as root."; exit 1; }
export DEBIAN_FRONTEND=noninteractive

echo "==> System update"
apt-get update -q
apt-get upgrade -yq
apt-get install -yq ca-certificates curl gnupg ufw unattended-upgrades rsync
dpkg-reconfigure -fnoninteractive unattended-upgrades

echo "==> Swap"
if ! swapon --show | grep -q /swapfile; then
  fallocate -l 2G /swapfile
  chmod 600 /swapfile
  mkswap /swapfile
  swapon /swapfile
  grep -q '^/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

echo "==> Docker"
if ! command -v docker >/dev/null; then
  install -m 0755 -d /etc/apt/keyrings
  curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
  chmod a+r /etc/apt/keyrings/docker.asc
  . /etc/os-release
  echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu ${VERSION_CODENAME} stable" \
    > /etc/apt/sources.list.d/docker.list
  apt-get update -q
  apt-get install -yq docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
fi
systemctl enable --now docker

echo "==> deploy user"
if ! id deploy >/dev/null 2>&1; then
  adduser --disabled-password --gecos "" deploy
fi
usermod -aG docker deploy
install -d -m 700 -o deploy -g deploy /home/deploy/.ssh
touch /home/deploy/.ssh/authorized_keys
# Keys already authorised for root (added in the Hetzner console) may log in as deploy too.
if [ -f /root/.ssh/authorized_keys ]; then
  while read -r key; do
    [ -n "$key" ] && ! grep -qxF "$key" /home/deploy/.ssh/authorized_keys && echo "$key" >> /home/deploy/.ssh/authorized_keys
  done < /root/.ssh/authorized_keys
fi
chown deploy:deploy /home/deploy/.ssh/authorized_keys
chmod 600 /home/deploy/.ssh/authorized_keys

echo "==> Folders"
install -d -o deploy -g deploy /opt/orbit /opt/orbit/app
# Snapshots hold all the data in one file: only root (cron) reads and writes them.
install -d -o root -g root -m 700 /opt/orbit/snapshots
find /opt/orbit/snapshots -name 'data-*.tar.gz' -exec chown root:root {} + -exec chmod 600 {} +
install -d -o deploy -g deploy /opt/orbit/data /opt/orbit/data/caddy
# The Node containers run as the image's "node" user (uid 1000).
for d in saude events fitness backups sync mcp ai; do
  install -d -o 1000 -g 1000 -m 750 "/opt/orbit/data/$d"
done

echo "==> Nightly data snapshot (03:30, keeps 14)"
cat > /etc/cron.d/orbit-snapshot <<'CRON'
30 3 * * * root umask 077 && tar -czf /opt/orbit/snapshots/data-$(date +\%F).tar.gz -C /opt/orbit data --exclude=data/caddy && find /opt/orbit/snapshots -name 'data-*.tar.gz' -mtime +14 -delete
CRON
chmod 644 /etc/cron.d/orbit-snapshot

echo "==> Off-site copy to Google Drive (04:15; does nothing until /opt/orbit/rclone.conf exists)"
command -v rclone >/dev/null || apt-get install -yq rclone
cat > /etc/cron.d/orbit-offsite <<'CRON'
15 4 * * * root [ -f /opt/orbit/app/deploy/offsite-backup.sh ] && bash /opt/orbit/app/deploy/offsite-backup.sh
CRON
chmod 644 /etc/cron.d/orbit-offsite

echo "==> Firewall"
ufw allow OpenSSH
ufw allow 80/tcp
ufw allow 443/tcp
ufw allow 443/udp
ufw --force enable

echo "==> SSH: keys only"
cat > /etc/ssh/sshd_config.d/90-orbit.conf <<'SSH'
PasswordAuthentication no
KbdInteractiveAuthentication no
PermitRootLogin prohibit-password
SSH
systemctl reload ssh || systemctl reload sshd

echo
echo "Done. Next: add the GitHub secrets (docs/DEPLOYMENT.md) and run the Deploy workflow."
docker --version
docker compose version
