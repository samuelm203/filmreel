#!/usr/bin/env bash
# Downloads and starts the newest version of main, and the newest image of it: GitHub builds one every week, with the
# patches for Java and the system. Caddy is updated as well.
# A version that does not start is replaced by the one before it.
set -euo pipefail
source "$(dirname "$0")/common.sh"

main() {
  local deployed_file=$DATA_DIR/.deployed before latest running
  before=$(git -C "$REPO_DIR" rev-parse HEAD)
  git -C "$REPO_DIR" fetch -q origin main
  latest=$(git -C "$REPO_DIR" rev-parse origin/main)
  running=$(image_id filmreel:current) || true
  if ! fetch_image "$latest"; then
    echo "The image of $latest could not be downloaded; GitHub may still be building it. The next run tries again." >&2
    return 1
  fi
  if [[ -f $deployed_file && $(<"$deployed_file") == "$latest" && $(image_id filmreel:current) == "$running" ]]; then
    start "$latest" "$latest" || { echo "filmreel does not answer." >&2; return 1; }
    docker image prune -f >/dev/null
    echo "Already up to date."
    check_age
    return
  fi

  git -C "$REPO_DIR" reset -q --hard "$latest"
  if ! start "$before" "$latest"; then
    echo "The new version does not start." >&2
    if docker image inspect filmreel:previous >/dev/null 2>&1; then
      docker tag filmreel:previous filmreel:current
      git -C "$REPO_DIR" reset -q --hard "$before"
      start "$latest" "$before" && echo "The version before it is running again." >&2
    fi
    return 1
  fi

  echo "$latest" >"$deployed_file"
  docker image prune -f >/dev/null
  echo "Now running $latest"
  check_age
}

# GitHub stops the weekly builds of a repository in which nothing happens for 60 days.
check_age() {
  local built days
  built=$(docker image inspect -f '{{index .Config.Labels "org.opencontainers.image.created"}}' filmreel:current)
  [[ -n $built ]] || return 0
  days=$((($(date +%s) - $(date -d "$built" +%s)) / 86400))
  ((days <= 15)) || { echo "The image is $days days old. Check the weekly builds on GitHub." >&2; return 1; }
}

# Starts what is now current, after the files here have changed from one commit to another.
start() {
  if ! is_beside_bookshelf; then
    compose pull -q caddy || echo "Caddy could not be updated and stays as it is." >&2
    # Caddy keeps the file it was started with.
    git -C "$REPO_DIR" diff --quiet "$1" "$2" -- deploy/Caddyfile || compose rm -sf caddy
  fi
  compose up -d && wait_until_healthy
}

# Read as a whole before it runs, because the update replaces this file.
main "$@"
exit
