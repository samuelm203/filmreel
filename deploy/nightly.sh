#!/usr/bin/env bash
# The nightly job: saves a copy of the database, sends it away and then updates. Without a new copy there is no update,
# because an update can change the database. Healthchecks.io raises the alarm if a night fails or does not happen.
set -euo pipefail
source "$(dirname "$0")/common.sh"

main() {
  local directory status=0 url
  directory=$(dirname "$0")
  { "$directory/backup.sh" && "$directory/send-copy.sh" && "$directory/update.sh"; } || status=$?
  url=$(setting HEALTHCHECK_URL)
  if [[ -n $url ]]; then
    curl -fsS --max-time 20 --retry 5 -o /dev/null "$url/$status" || echo "Healthchecks.io could not be reached." >&2
  fi
  return "$status"
}

# Read as a whole before it runs, because the update replaces this file.
main "$@"
exit
