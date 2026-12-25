#!/usr/bin/env bash
# Tests backup.sh and restore.sh with real databases, but with stand-ins for Docker and the app.
set -euo pipefail

here=$(cd "$(dirname "$0")" && pwd)
app=filmreel
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
failures=0

mkdir "$work/bin"
# Remembers whether the app runs. A file named refuse-<command> makes that command fail.
cat >"$work/bin/docker" <<'STUB'
#!/usr/bin/env bash
for word in "$@"; do
  case $word in
    stop | up)
      [[ ! -e $STATE/refuse-$word ]] || exit 1
      if [[ $word == up ]]; then touch "$STATE/running"; else rm -f "$STATE/running"; fi
      ;;
  esac
done
STUB
cat >"$work/bin/curl" <<'STUB'
#!/usr/bin/env bash
[[ -e $STATE/running && ! -e $STATE/refuse-health ]]
STUB
echo '#!/usr/bin/env bash' >"$work/bin/sleep"
chmod +x "$work"/bin/*
export PATH=$work/bin:$PATH

# A server with a running app, a database that says "now" and a copy that says "before".
new_server() {
  STATE=$(mktemp -d "$work/server-XXXX")
  DATA_DIR=$STATE/data BACKUP_DIR=$STATE/backups SETTINGS=$STATE/settings
  export STATE DATA_DIR BACKUP_DIR SETTINGS
  mkdir "$DATA_DIR" "$BACKUP_DIR"
  echo "BESIDE_BOOKSHELF=yes" >"$SETTINGS"
  touch "$STATE/running"
  database=$DATA_DIR/$app.db
  copy=$BACKUP_DIR/$app-2026-01-01-000000.db
  fill "$database" now
  fill "$copy" before
}

fill() {
  sqlite3 "$1" "CREATE TABLE word (text); INSERT INTO word VALUES ('$2'); CREATE TABLE filler (text);
    WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 2000) INSERT INTO filler SELECT hex(randomblob(20)) FROM n;"
}

# Overwrites the middle of the database, so that its beginning still looks fine.
damage() { dd if=/dev/urandom of="$1" bs=4096 seek=5 count=5 conv=notrunc status=none; }

run() { "$here/$1" "${@:2}" >"$STATE/output" 2>&1; }
word_in() { sqlite3 "$1" "SELECT text FROM word" 2>/dev/null; }
leftovers() { find "$DATA_DIR" "$BACKUP_DIR" \( -name '*.part*' -o -name 'restored.db*' \) | grep -q .; }

check() {
  local what=$1
  shift
  if "$@"; then
    echo "ok      $what"
  else
    echo "FAILED  $what"
    sed 's/^/          /' "$STATE/output"
    failures=$((failures + 1))
  fi
}
is() { [[ $1 == "$2" ]]; }
not() { ! "$@"; }
says() { grep -q -- "$1" "$STATE/output"; }

echo "== A healthy database"
new_server
check "is restored" run restore.sh "$copy"
check "has the content of the copy" is "$(word_in "$database")" before
check "was saved first" is "$(word_in "$(find "$BACKUP_DIR" -name "$app-*.db" ! -path "$copy")")" now
check "leaves nothing else behind" is "$(ls "$DATA_DIR")" "$app.db"
check "leaves the app running" test -e "$STATE/running"

echo "== A damaged database"
new_server
damage "$database"
cp "$database" "$STATE/damaged"
echo wal >"$database-wal"
echo shm >"$database-shm"
check "is replaced" run restore.sh "$copy"
check "has the content of the copy" is "$(word_in "$database")" before
kept=$(find "$DATA_DIR" -name "$app-before-restore-*.db")
check "is kept" cmp -s "$STATE/damaged" "$kept"
check "is kept with its write-ahead log" is "$(cat "$kept-wal" "$kept-shm" 2>&1)" $'wal\nshm'
check "is kept in a place the script tells" says "$kept"
check "leaves no unfinished files" not leftovers
check "leaves the app running" test -e "$STATE/running"

echo "== A file that is no database at all"
new_server
echo "This is not a database, but long enough to be looked at as if it were one." >"$database"
check "is replaced" run restore.sh "$copy"
check "has the content of the copy" is "$(word_in "$database")" before
check "is kept" grep -q "not a database" "$(find "$DATA_DIR" -name "$app-before-restore-*.db")"

echo "== A missing database"
new_server
rm "$database"
check "is restored" run restore.sh "$copy"
check "has the content of the copy" is "$(word_in "$database")" before
check "leaves the app running" test -e "$STATE/running"

echo "== A damaged copy"
new_server
damage "$copy"
check "is refused" not run restore.sh "$copy"
check "leaves the database alone" is "$(word_in "$database")" now
check "leaves the app running" test -e "$STATE/running"

echo "== The app cannot be stopped"
new_server
touch "$STATE/refuse-stop"
check "fails" not run restore.sh "$copy"
check "leaves the database alone" is "$(word_in "$database")" now
check "leaves no unfinished files" not leftovers
check "leaves the app running" test -e "$STATE/running"
check "says that nothing was restored" says "Nothing was restored"

echo "== The copy cannot be put in place"
new_server
damage "$database"
cp "$database" "$STATE/damaged"
echo wal >"$database-wal"
# Fails only for the step that replaces the database.
cat >"$work/bin/mv" <<'STUB'
#!/usr/bin/env bash
[[ $1 != */restored.db ]] && exec /usr/bin/mv "$@"
STUB
chmod +x "$work/bin/mv"
check "fails" not run restore.sh "$copy"
rm "$work/bin/mv"
check "puts the database back as it was" cmp -s "$STATE/damaged" "$database"
check "puts its write-ahead log back" is "$(cat "$database-wal")" wal
check "leaves nothing else behind" is "$(ls "$DATA_DIR" | wc -l)" 2
check "leaves the app running" test -e "$STATE/running"
check "says that nothing was restored" says "Nothing was restored"

echo "== The app does not start again"
new_server
touch "$STATE/refuse-up"
check "fails" not run restore.sh "$copy"
check "says that the app is stopped" says "is not running"

echo "== The app does not answer"
new_server
touch "$STATE/refuse-health"
check "fails" not run restore.sh "$copy"
check "says so" says "does not answer"

echo "== Saving a copy of a damaged database"
new_server
damage "$database"
check "fails" not run backup.sh
check "leaves no unfinished files" not leftovers

echo "== Files of failed runs from before"
new_server
touch -d "20 days ago" "$BACKUP_DIR/$app-2025-12-01-000000.db" "$BACKUP_DIR/$app-2025-12-01-000000.db.part"
check "a copy is saved" run backup.sh
check "the old files are gone" is "$(find "$BACKUP_DIR" -name '*2025-12-01*')" ""

echo
((failures == 0)) || { echo "$failures checks failed." >&2; exit 1; }
echo "All checks passed."
