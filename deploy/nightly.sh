#!/usr/bin/env bash
# The nightly job: first the copy of the database, then the update.
set -euo pipefail
directory=$(dirname "$0")

"$directory/backup.sh"
exec "$directory/update.sh"
