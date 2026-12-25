#!/usr/bin/env bash
# Sets or changes where the nightly copies are sent, see "Copies outside the server" in README.md. Sends one at once,
# and only keeps the settings if that works.
set -euo pipefail
source "$(dirname "$0")/common.sh"

command -v age >/dev/null && command -v jq >/dev/null || apt-get install -y -q age jq

read -rp "Public key of age (age1...): " recipient </dev/tty
[[ $recipient =~ ^age1[a-z0-9]+$ ]] || { echo "This is not the public key. It begins with age1. Never enter the private one here." >&2; exit 1; }
read -rp "keyID of Backblaze: " key_id </dev/tty
read -rsp "applicationKey of Backblaze: " key </dev/tty; echo
[[ $key_id =~ ^[A-Za-z0-9]+$ && $key =~ ^[A-Za-z0-9+/=]+$ ]] || { echo "This is not a key of Backblaze." >&2; exit 1; }
read -rp "Ping URL of Healthchecks.io (https://hc-ping.com/...): " url </dev/tty
[[ $url =~ ^https://hc-ping\.com/[A-Za-z0-9/_-]+$ ]] || { echo "This is not a ping URL." >&2; exit 1; }

kept=$SETTINGS
SETTINGS=$(mktemp "$kept.XXXX")
export SETTINGS
trap 'rm -f "$SETTINGS"' EXIT
cat "$kept" >"$SETTINGS"
save_setting COPY_RECIPIENT "$recipient"
save_setting B2_KEY_ID "$key_id"
save_setting B2_KEY "$key"
save_setting HEALTHCHECK_URL "${url%/}"

"$REPO_DIR/deploy/backup.sh"
"$REPO_DIR/deploy/send-copy.sh"
curl -fsS --max-time 20 --retry 5 -o /dev/null "${url%/}" || { echo "Healthchecks.io does not know this ping URL." >&2; exit 1; }
mv "$SETTINGS" "$kept"
echo "From now on, every night sends a copy."
