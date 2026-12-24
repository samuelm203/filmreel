#!/usr/bin/env bash
# Puts a copy made by backup.sh back. What was there before is saved first.
set -euo pipefail
source "$(dirname "$0")/common.sh"

copy=${1:-}
if [[ ! -f $copy ]]; then
  echo "Usage: restore.sh <copy>. The copies are:" >&2
  ls -1 "$BACKUP_DIR" >&2
  exit 1
fi
[[ $(sqlite3 "$copy" "PRAGMA integrity_check") == ok ]] || { echo "This copy is damaged." >&2; exit 1; }

# Set aside first, because saving what is there drops old copies, maybe this one.
restored=$DATA_DIR/restored.db
cp "$copy" "$restored"
compose stop filmreel
"$REPO_DIR/deploy/backup.sh"
rm -f "$DATA_DIR"/filmreel.db-wal "$DATA_DIR"/filmreel.db-shm
mv "$restored" "$DATA_DIR/filmreel.db"
compose up -d
wait_until_healthy && echo "Restored $copy"
