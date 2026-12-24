#!/usr/bin/env bash
# Sets or changes the Owner's password. Only its hash is stored.
set -euo pipefail
source "$(dirname "$0")/common.sh"

read -rsp "New password: " password </dev/tty; echo
read -rsp "Repeat it: " repeated </dev/tty; echo
[[ -n $password ]] || { echo "The password must not be empty." >&2; exit 1; }
[[ $password == "$repeated" ]] || { echo "The two entries differ." >&2; exit 1; }

docker image inspect filmreel:current >/dev/null 2>&1 || fetch_image latest
hash=$(printf '%s\n' "$password" | docker run --rm -i filmreel:current hash-password | grep '^\$argon2id\$')
save_setting FILMREEL_PASSWORD_HASH "$hash"

compose up -d
wait_until_healthy && echo "The password is set and filmreel is running."
