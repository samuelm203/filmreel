#!/usr/bin/env bash
# Encrypts the copy backup.sh has just made and sends it to Backblaze B2, where it survives the loss of this server.
# Only the private key can open it, and that is not on this server.
set -euo pipefail
source "$(dirname "$0")/common.sh"

B2_URL=${B2_URL:-https://api.backblazeb2.com}
recipient=$(setting COPY_RECIPIENT)
key_id=$(setting B2_KEY_ID)
key=$(setting B2_KEY)

if [[ -z $recipient$key_id$key$(setting HEALTHCHECK_URL) ]]; then
  echo "The copies stay on this server only. To send them elsewhere, run set-copies.sh." >&2
  exit 0
fi
[[ -n $recipient && -n $key_id && -n $key ]] || { echo "Settings for the copies are missing. Run set-copies.sh." >&2; exit 1; }

copy=$(find "$BACKUP_DIR" -name 'filmreel-*.db' -mmin -60 | sort | tail -n 1)
[[ -n $copy ]] || { echo "There is no new copy to send." >&2; exit 1; }

sealed=$copy.age
answer=$(mktemp)
trap 'rm -f "$sealed" "$answer"' EXIT
age -r "$recipient" -o "$sealed" "$copy"
sha1=$(sha1sum "$sealed" | cut -d ' ' -f 1)

# Calls Backblaze and keeps its answer. Headers come from standard input, because other users of the server could see
# them among the arguments.
call() {
  curl -sS --fail-with-body --connect-timeout 20 --max-time 900 -o "$answer" -H @- "$@"
}

send() {
  local token api bucket excess
  printf 'Authorization: Basic %s\n' "$(printf '%s:%s' "$key_id" "$key" | base64 -w 0)" |
    call "$B2_URL/b2api/v4/b2_authorize_account" || return 1
  if ! jq -e '.apiInfo.storageApi.allowed.capabilities | index("writeFiles")' "$answer" >/dev/null; then
    echo "The key of Backblaze may not write files, or its answer has changed." >&2
    exit 1
  fi
  excess=$(jq -r '.apiInfo.storageApi.allowed.capabilities
    - (.apiInfo.storageApi.allowed.capabilities - ["readFiles", "deleteFiles", "writeBuckets", "deleteBuckets", "writeKeys", "bypassGovernance"])
    | join(", ")' "$answer")
  if [[ -n $excess ]]; then
    echo "The key of Backblaze can do more than send: $excess. Whoever takes over this server could use that." >&2
    exit 1
  fi
  token=$(jq -r .authorizationToken "$answer")
  api=$(jq -r .apiInfo.storageApi.apiUrl "$answer")
  bucket=$(jq -r '.apiInfo.storageApi.allowed.buckets[0].id // empty' "$answer")
  [[ -n $bucket ]] || { echo "The key of Backblaze has to be limited to one bucket." >&2; exit 1; }

  printf 'Authorization: %s\n' "$token" |
    call --json "{\"bucketId\":\"$bucket\"}" "$api/b2api/v4/b2_get_upload_url" || return 1
  printf 'Authorization: %s\nX-Bz-File-Name: %s\nX-Bz-Content-Sha1: %s\nContent-Type: application/octet-stream\n' \
    "$(jq -r .authorizationToken "$answer")" "filmreel/$(basename "$sealed")" "$sha1" |
    call -X POST -T "$sealed" "$(jq -r .uploadUrl "$answer")"
}

# Backblaze may be busy, and then wants to be asked for another address.
for pause in 2 5 15 30 0; do
  if send; then
    echo "Sent $(basename "$sealed") to Backblaze"
    exit 0
  fi
  jq -r '"Backblaze says: \(.code // "") \(.message // "")"' "$answer" >&2 2>/dev/null || true
  sleep "$pause"
done
echo "The copy could not be sent to Backblaze." >&2
exit 1
