#!/usr/bin/env bash
# Sets up filmreel on an Ubuntu server, either a fresh one or that of Bookshelf. Safe to run again.
#   sudo bash setup.sh filmreel.example.com
set -euo pipefail

domain=${1:-}
[[ $EUID -eq 0 ]] || { echo "Run this with sudo." >&2; exit 1; }
[[ $domain =~ ^[A-Za-z0-9.-]+$ ]] || { echo "Usage: sudo bash setup.sh <domain>" >&2; exit 1; }

beside_bookshelf=no
if [[ -d /opt/bookshelf ]]; then
  beside_bookshelf=yes
  docker network inspect bookshelf_default >/dev/null || { echo "Bookshelf is installed, but not running. Start it first." >&2; exit 1; }
fi

export DEBIAN_FRONTEND=noninteractive
apt-get update -q
apt-get install -y -q docker.io docker-compose-v2 git sqlite3 curl age jq

# The smallest servers have only 1 GB of memory, which is tight for the app and an update at once.
if (($(awk '/MemTotal/ {print $2}' /proc/meminfo) < 3000000)) && [[ ! -f /swapfile ]]; then
  fallocate -l 3G /swapfile
  chmod 600 /swapfile
  mkswap /swapfile
  swapon /swapfile
  echo "/swapfile none swap sw 0 0" >>/etc/fstab
fi

[[ -d /opt/filmreel ]] || git clone https://github.com/samuelm203/filmreel /opt/filmreel
source /opt/filmreel/deploy/common.sh

mkdir -p "$DATA_DIR"
touch "$SETTINGS"
chmod 600 "$SETTINGS"
sed -i '/^DOMAIN=/d; /^BESIDE_BOOKSHELF=/d' "$SETTINGS"
printf 'DOMAIN=%s\nBESIDE_BOOKSHELF=%s\n' "$domain" "$beside_bookshelf" >>"$SETTINGS"

commit=$(git -C "$REPO_DIR" rev-parse HEAD)
fetch_image "$commit" || { echo "The image of $commit could not be downloaded; GitHub may still be building it. Try again in a few minutes." >&2; exit 1; }
grep -q '^FILMREEL_PASSWORD_HASH=' "$SETTINGS" || "$REPO_DIR/deploy/set-password.sh"
grep -q '^FILMREEL_TMDB_TOKEN=' "$SETTINGS" || "$REPO_DIR/deploy/set-tmdb-token.sh"
compose up -d
wait_until_healthy
echo "$commit" >"$DATA_DIR/.deployed"

cp "$REPO_DIR"/deploy/filmreel-nightly.{service,timer} /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now filmreel-nightly.timer

echo "filmreel is running."
if [[ $beside_bookshelf == yes ]]; then
  echo "It is at https://$domain once the Caddy of Bookshelf passes on requests for it, see deploy/README.md."
else
  echo "It is at https://$domain."
fi
