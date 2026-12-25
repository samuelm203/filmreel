#!/usr/bin/env bash
# Tests what the nightly job sends away and when it raises the alarm. fake-storage.py stands in for Backblaze and
# Healthchecks.io, and a script for update.sh.
set -euo pipefail

here=$(cd "$(dirname "$0")" && pwd)
app=filmreel
work=$(mktemp -d)
failures=0

mkdir "$work/deploy" "$work/received"
cp "$here"/*.sh "$work/deploy"
echo 'touch "$DATA_DIR/updated"; [[ ! -e $DATA_DIR/refuse-update ]]' | cat <(echo '#!/usr/bin/env bash') - >"$work/deploy/update.sh"
# Waiting between tries is not what is tested here.
mkdir "$work/bin"
printf '#!/usr/bin/env bash\n' >"$work/bin/sleep"
chmod +x "$work/bin/sleep"

python3 "$here/fake-storage.py" "$work/received" >"$work/port" &
server=$!
trap 'kill "$server"; rm -rf "$work"' EXIT
for _ in $(seq 50); do [[ -s $work/port ]] && break || sleep 0.1; done
export PATH=$work/bin:$PATH
B2_URL=http://127.0.0.1:$(<"$work/port")
export B2_URL
age-keygen -o "$work/key" 2>/dev/null

# A server with a database that says "now". What Backblaze should do is in the id of its key.
new_server() {
  rm -rf "$work"/received/*
  DATA_DIR=$(mktemp -d "$work/data-XXXX") BACKUP_DIR=$(mktemp -d "$work/backups-XXXX") SETTINGS=$DATA_DIR/settings
  export DATA_DIR BACKUP_DIR SETTINGS
  sqlite3 "$DATA_DIR/$app.db" "CREATE TABLE word (text); INSERT INTO word VALUES ('now')"
  touch "$SETTINGS"
  [[ -z ${1:-} ]] || cat >"$SETTINGS" <<END
COPY_RECIPIENT='$(age-keygen -y "$work/key")'
B2_KEY_ID='$1'
B2_KEY='secret'
HEALTHCHECK_URL='$B2_URL/ping'
END
}

run() { "$work/deploy/$1" >"$work/output" 2>&1; }
received() { find "$work/received" -type f -name '*.age' | wc -l; }
pinged() { cat "$work/received/pings" 2>/dev/null || true; }

check() {
  local what=$1
  shift
  if "$@"; then
    echo "ok      $what"
  else
    echo "FAILED  $what"
    sed 's/^/          /' "$work/output"
    failures=$((failures + 1))
  fi
}
is() { [[ $1 == "$2" ]] || { echo "expected '$2', got '$1'" >>"$work/output"; return 1; }; }
not() { ! "$@"; }
says() { grep -q -- "$1" "$work/output"; }

echo "== A good night"
new_server good
check "succeeds" run nightly.sh
check "sends one copy" is "$(received)" 1
sent=$(find "$work/received" -name '*.age')
check "names it after the app and the night" grep -qE "/$app/$app-[0-9-]+\.db\.age$" <<<"$sent"
check "encrypts it" not grep -q "SQLite format" "$sent"
age -d -i "$work/key" -o "$work/opened.db" "$sent" </dev/null || true
check "can be opened with the private key" is "$(sqlite3 "$work/opened.db" "SELECT text FROM word")" now
check "updates" test -e "$DATA_DIR/updated"
check "gives a sign of life" is "$(pinged)" 0
check "leaves only the copy behind" is "$(find "$BACKUP_DIR" -type f ! -name '*.db')" ""

echo "== Backblaze is busy at first"
new_server busy
check "succeeds" run nightly.sh
check "sends one copy" is "$(received)" 1

echo "== The copy cannot be sent"
for key in wrong down reads useless deletes; do
  new_server "$key"
  check "$key: fails" not run nightly.sh
  check "$key: does not update" test ! -e "$DATA_DIR/updated"
  check "$key: raises the alarm" is "$(pinged)" 1
  check "$key: keeps the copy on the server" is "$(find "$BACKUP_DIR" -type f -name '*.db' | wc -l)" 1
  check "$key: does not show the secret" not says secret
done
check "says what is wrong with a key that can do too much" says "deleteFiles"

echo "== The database cannot be saved"
new_server good
echo "This is not a database, but long enough to be looked at as if it were one." >"$DATA_DIR/$app.db"
check "fails" not run nightly.sh
check "sends nothing" is "$(received)" 0
check "does not update" test ! -e "$DATA_DIR/updated"
check "raises the alarm" is "$(pinged)" 1

echo "== The database is gone"
new_server good
rm "$DATA_DIR/$app.db"
check "fails" not run nightly.sh
check "raises the alarm" is "$(pinged)" 1

echo "== The update fails"
new_server good
touch "$DATA_DIR/refuse-update"
check "fails" not run nightly.sh
check "raises the alarm" is "$(pinged)" 1

echo "== No place for the copies is set"
new_server
check "succeeds" run nightly.sh
check "says so" says "set-copies.sh"
check "updates" test -e "$DATA_DIR/updated"

echo "== Only a part of the settings is there"
new_server good
sed -i '/^B2_KEY=/d' "$SETTINGS"
check "fails" not run nightly.sh
check "raises the alarm" is "$(pinged)" 1

echo
((failures == 0)) || { echo "$failures checks failed." >&2; exit 1; }
echo "All checks passed."
