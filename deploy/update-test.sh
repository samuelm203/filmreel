#!/usr/bin/env bash
# Tests what update.sh replaces and when it goes back, with a real repository but a stand-in for Docker and the app.
set -euo pipefail

here=$(cd "$(dirname "$0")" && pwd)
app=filmreel
image=ghcr.io/samuelm203/$app
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
failures=0
export GIT_CONFIG_GLOBAL=/dev/null GIT_AUTHOR_NAME=test GIT_AUTHOR_EMAIL=test@example.com
export GIT_COMMITTER_NAME=test GIT_COMMITTER_EMAIL=test@example.com

mkdir "$work/bin"
# An image is a file with its id and the time it was made. What runs is noted in running-app and running-caddy.
cat >"$work/bin/docker" <<'STUB'
#!/usr/bin/env bash
file() { echo "$STATE/$1/${2//[\/:]/_}"; }
case "$1 $2" in
  "pull -q") cp "$(file registry "$3")" "$(file images "$3")" ;;
  "tag "*) cp "$(file images "$2")" "$(file images "$3")" ;;
  "rmi "*) rm "$(file images "$2")" ;;
  "image prune") ;;
  "image inspect")
    ref=${*: -1}
    [[ -e $(file images "$ref") ]] || exit 1
    read -r id created <"$(file images "$ref")"
    case "$*" in
      *created*) echo "$created" ;;
      *Id*) echo "$id" ;;
    esac
    ;;
  "compose "*)
    case "$*" in
      *" pull -q caddy") cp "$(file registry caddy:2)" "$(file images caddy:2)" ;;
      *" rm -sf caddy") rm -f "$STATE/running-caddy" ;;
      *" up -d")
        cut -d ' ' -f 1 "$(file images "$APP:current")" >"$STATE/running-app"
        cut -d ' ' -f 1 "$(file images caddy:2)" >"$STATE/running-caddy" 2>/dev/null || true
        ;;
      *) echo "unexpected: docker $*" >&2; exit 1 ;;
    esac
    ;;
  *) echo "unexpected: docker $*" >&2; exit 1 ;;
esac
STUB
cat >"$work/bin/curl" <<'STUB'
#!/usr/bin/env bash
! grep -q broken "$STATE/running-app"
STUB
echo '#!/usr/bin/env bash' >"$work/bin/sleep"
chmod +x "$work"/bin/*
export PATH=$work/bin:$PATH APP=$app

# publish <tag> <id> [<when>] puts an image into the registry.
publish() {
  echo "$2 $(date -u -d "${3:-now}" +%FT%TZ)" >"$STATE/registry/$(tr '/:' '__' <<<"$image:$1")"
}
publish_caddy() { echo "$1" >"$STATE/registry/caddy_2"; }
commit() {
  git -C "$STATE/origin" commit -q --allow-empty -m "$1"
  git -C "$STATE/origin" rev-parse HEAD
}

# A server that runs image "one" of the only commit, and Caddy "a".
new_server() {
  STATE=$(mktemp -d "$work/server-XXXX")
  DATA_DIR=$STATE/data SETTINGS=$STATE/settings
  export STATE DATA_DIR SETTINGS
  mkdir "$STATE/images" "$STATE/registry" "$DATA_DIR"
  echo "BESIDE_BOOKSHELF=${1:-no}" >"$SETTINGS"
  git init -q -b main "$STATE/origin"
  cp -r "$here" "$STATE/origin/deploy"
  git -C "$STATE/origin" add .
  first=$(commit first)
  git clone -q "$STATE/origin" "$STATE/repo"
  publish "$first" one
  publish_caddy a
  run
}

run() { "$STATE/repo/deploy/update.sh" >"$STATE/output" 2>&1; }
running() { cat "$STATE/running-$1"; }
image_of() { cut -d ' ' -f 1 "$STATE/images/${app}_$1"; }
at() { git -C "$STATE/repo" rev-parse HEAD; }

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
is() { [[ $1 == "$2" ]] || { echo "expected '$2', got '$1'" >>"$STATE/output"; return 1; }; }
not() { ! "$@"; }
says() { grep -q -- "$1" "$STATE/output"; }

echo "== The first image"
new_server
check "runs" is "$(running app)" one

echo "== Nothing is new"
check "succeeds" run
check "says so" says "Already up to date"
check "keeps the image" is "$(running app)" one

echo "== A new commit"
second=$(commit second)
publish "$second" two
check "succeeds" run
check "runs the new image" is "$(running app)" two
check "keeps the one before" is "$(image_of previous)" one
check "is at the new commit" is "$(at)" "$second"

echo "== A new image of the same commit"
publish "$second" three
check "succeeds" run
check "runs the new image" is "$(running app)" three
check "keeps the one before" is "$(image_of previous)" two
check "then has nothing new" run
check "still keeps the one before" is "$(image_of previous)" two

echo "== A new Caddy without a commit"
publish_caddy b
check "succeeds" run
check "runs the new Caddy" is "$(running caddy)" b
check "keeps the image" is "$(running app)" three

echo "== A new image of the same commit that does not start"
publish "$second" broken
check "fails" not run
check "runs the one before" is "$(running app)" three
check "fails again the next night" not run
check "still runs the one before" is "$(running app)" three
publish "$second" four
check "recovers with the next image" run
check "runs it" is "$(running app)" four

echo "== A new commit that does not start"
third=$(commit third)
publish "$third" broken
check "fails" not run
check "runs the image before" is "$(running app)" four
check "is at the commit before" is "$(at)" "$second"

echo "== An image that is not there yet"
new_server
commit second >/dev/null
check "fails" not run
check "keeps the image" is "$(running app)" one
check "is at the commit before" is "$(at)" "$first"

echo "== GitHub no longer builds new images"
new_server
publish "$first" old "16 days ago"
check "fails" not run
check "says so" says "days old"
check "runs the image anyway" is "$(running app)" old
publish "$first" fresh "8 days ago"
check "succeeds with a newer one" run

echo "== Beside Bookshelf"
new_server yes
publish_caddy b
check "succeeds" run
check "leaves Caddy to Bookshelf" is "$(running caddy)" ""

echo
((failures == 0)) || { echo "$failures checks failed." >&2; exit 1; }
echo "All checks passed."
