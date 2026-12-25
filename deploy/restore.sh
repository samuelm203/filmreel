#!/usr/bin/env bash
# Puts a copy made by backup.sh back. What was there before is saved first, or kept as it is if it is too damaged for that.
set -euo pipefail
source "$(dirname "$0")/common.sh"

copy=${1:-}
if [[ ! -f $copy ]]; then
  echo "Usage: restore.sh <copy>. The copies are:" >&2
  ls -1 "$BACKUP_DIR" >&2
  exit 1
fi
[[ $(sqlite3 "$copy" "PRAGMA integrity_check") == ok ]] || { echo "This copy is damaged." >&2; exit 1; }

database=$DATA_DIR/filmreel.db
# Set aside first, because saving what is there drops old copies, maybe this one.
restored=$DATA_DIR/restored.db
kept=$DATA_DIR/filmreel-before-restore-$(date +%Y-%m-%d-%H%M%S).db
is_kept=
is_replaced=

# If anything fails before the copy is in place, everything is put back and the app started again.
finish() {
  local status=$?
  [[ -z $is_replaced ]] || return "$status"
  rm -f "$restored"
  if [[ -n $is_kept ]]; then
    rm -f "$database-wal" "$database-shm"
    for suffix in "" -wal -shm; do
      [[ ! -e $kept$suffix ]] || mv "$kept$suffix" "$database$suffix"
    done
  else
    rm -f "$kept" "$kept-wal" "$kept-shm"
  fi
  echo "Nothing was restored." >&2
  compose up -d || echo "filmreel is not running. Start it with: sudo docker start filmreel-filmreel-1" >&2
  return "$status"
}
trap finish EXIT

cp "$copy" "$restored"
compose stop filmreel
# Before anything opens the database, because that alone can change the files of a damaged one.
for suffix in "" -wal -shm; do
  [[ ! -e $database$suffix ]] || cp -p "$database$suffix" "$kept$suffix"
done
is_kept=yes
is_saved=
if [[ -f $database ]]; then
  if "$REPO_DIR/deploy/backup.sh"; then
    is_saved=yes
  else
    echo "The database could not be saved as a copy, so its files are kept." >&2
  fi
fi
rm -f "$database-wal" "$database-shm"
mv "$restored" "$database"
is_replaced=yes

if [[ -n $is_saved ]]; then
  rm -f "$kept" "$kept-wal" "$kept-shm"
elif [[ -e $kept ]]; then
  echo "What was there before is in $kept"
fi
compose up -d || { echo "$copy is in place, but filmreel is not running." >&2; exit 1; }
wait_until_healthy || { echo "$copy is in place, but filmreel does not answer." >&2; exit 1; }
echo "Restored $copy"
