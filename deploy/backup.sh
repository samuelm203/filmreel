#!/usr/bin/env bash
# Copies the database while the app keeps running, and drops copies older than two weeks.
set -euo pipefail
source "$(dirname "$0")/common.sh"

database=$DATA_DIR/filmreel.db
[[ -f $database ]] || { echo "There is no database yet."; exit 0; }

mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"
copy=$BACKUP_DIR/filmreel-$(date +%Y-%m-%d-%H%M%S).db
# What a failed run leaves behind is of no use.
trap 'rm -f "$copy.part"*' EXIT
sqlite3 "$database" ".timeout 10000" ".backup '$copy.part'"
[[ $(sqlite3 "$copy.part" "PRAGMA integrity_check") == ok ]] || { echo "The copy is damaged." >&2; exit 1; }
mv "$copy.part" "$copy"

find "$BACKUP_DIR" -name 'filmreel-*.db*' -mtime +13 -delete
echo "Saved $copy"
