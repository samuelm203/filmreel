#!/usr/bin/env bash
# Sets or changes the API Read Access Token of TMDB, from https://www.themoviedb.org/settings/api.
set -euo pipefail
source "$(dirname "$0")/common.sh"

read -rsp "API Read Access Token of TMDB: " token </dev/tty; echo
[[ $token =~ ^[A-Za-z0-9._-]+$ ]] || { echo "This is not a token. It is one long word that begins with eyJ." >&2; exit 1; }

# The header comes from standard input, because other users of the server could see it among the arguments.
status=$(printf 'Authorization: Bearer %s\n' "$token" |
  curl -s -m 20 -o /dev/null -w '%{http_code}' -H @- https://api.themoviedb.org/3/configuration) || true
if [[ $status == 401 ]]; then
  echo "TMDB does not accept this token. Take the long API Read Access Token, not the short API Key." >&2
  exit 1
fi
[[ $status == 200 ]] || echo "TMDB could not be asked whether the token is right, so it is saved unchecked." >&2
save_setting FILMREEL_TMDB_TOKEN "$token"

compose up -d
wait_until_healthy && echo "The token is set and filmreel is running."
