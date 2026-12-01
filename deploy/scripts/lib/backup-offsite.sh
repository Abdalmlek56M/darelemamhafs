# shellcheck shell=bash
# Off-site copy and verification with rclone (sourced by dar-backup).
# shellcheck disable=SC2034,SC2154

remote() { rclone --config "$RCLONE_CONFIG_FILE" "$@"; }

remote_size() { # <remote file> -> size in bytes, empty when unknown
  remote lsjson --no-mimetype --no-modtime "$1" 2>/dev/null \
    | sed -n 's/.*"Size":[[:space:]]*\([0-9][0-9]*\).*/\1/p' | head -n 1 || true
}

# Copies one file and succeeds only when the remote size matches the local size.
upload_verified() { # <local file>
  local name
  name="$(basename -- "$1")"
  remote copy "$1" "${REMOTE_PATH}/" --include "$name" 2>"$TMP_DIR/rclone-copy.err" || return 1
  [ "$(remote_size "${REMOTE_PATH}/$name")" = "$(stat -c %s "$1")" ]
}

offsite_fail() {
  OFFSITE_STATUS="failed"
  OFFSITE_ERROR="$1"
  FINAL_STATUS="failed"
}

check_remote_encryption() {
  local remote_name="${RCLONE_REMOTE%%:*}" remote_type
  remote_type="$(remote config show "$remote_name" 2>/dev/null | sed -n 's/^type = //p' | head -n 1 | tr -d '[:space:]' || true)"
  if [ "$remote_type" = "crypt" ]; then
    OFFSITE_ENCRYPTED="true"
    return 0
  fi
  OFFSITE_ENCRYPTED="false"
  add_warning "off-site remote '$remote_name' is not rclone crypt (type=${remote_type:-unknown}); the owner must enable an encrypted remote"
  log "WARN: off-site remote is NOT rclone crypt; files are not end-to-end encrypted."
}

verify_remote_dump() {
  local dump="${REMOTE_PATH}/$(basename -- "$FILE")"
  REMOTE_SIZE="$(remote_size "$dump")"
  if remote hashsum SHA-256 "$dump" >"$TMP_DIR/rclone-hash.out" 2>"$TMP_DIR/rclone-hash.err"; then
    REMOTE_SHA="$(awk 'NR==1 {print $1}' "$TMP_DIR/rclone-hash.out" | tr -d '[:space:]' || true)"
    case "$REMOTE_SHA" in
      ''|*[!0-9a-fA-F]*) REMOTE_SHA="" ;;
    esac
  fi
  if [ -z "$REMOTE_SIZE" ]; then
    offsite_fail "offsite dump exists but its size could not be verified"
  elif [ "$REMOTE_SIZE" != "$SIZE_BYTES" ]; then
    offsite_fail "offsite size mismatch (local=$SIZE_BYTES remote=$REMOTE_SIZE)"
  elif [ -n "$REMOTE_SHA" ] && [ "$REMOTE_SHA" != "$SHA256" ]; then
    offsite_fail "offsite SHA-256 mismatch"
  else
    OFFSITE_STATUS="verified"
    OFFSITE_VERIFY_MODE="size"
    [ -z "$REMOTE_SHA" ] || OFFSITE_VERIFY_MODE="size+sha256"
  fi
}

offsite_copy() {
  [ -n "${RCLONE_REMOTE:-}" ] || return 0
  if [ ! -f "$RCLONE_CONFIG_FILE" ]; then
    offsite_fail "rclone config not found at $RCLONE_CONFIG_FILE"
    return 0
  fi
  if ! command -v rclone >/dev/null 2>&1; then
    offsite_fail "rclone executable not found"
    return 0
  fi
  local root="${RCLONE_REMOTE%/}" extra_file
  REMOTE_PATH="${root}/${RCLONE_DEST_SUBDIR#/}"
  check_remote_encryption
  log "INFO: copying dump offsite: ${REMOTE_PATH}/$(basename -- "$FILE")"
  if ! remote copy "$FILE" "${REMOTE_PATH}/" --include "$(basename -- "$FILE")" 2>"$TMP_DIR/rclone-copy.err"; then
    offsite_fail "rclone copy failed for the dump"
    tail -n 3 "$TMP_DIR/rclone-copy.err" 2>/dev/null || true
    return 0
  fi
  OFFSITE_UPLOADED=1
  verify_remote_dump
  log "INFO: offsite dump status=$OFFSITE_STATUS verification=$OFFSITE_VERIFY_MODE size=${REMOTE_SIZE:-unknown}"
  [ "$OFFSITE_STATUS" = "verified" ] || return 0
  for extra_file in ${EXTRA_FILES[@]+"${EXTRA_FILES[@]}"}; do
    if ! upload_verified "$extra_file"; then
      offsite_fail "offsite copy or verification failed for $(basename -- "$extra_file")"
      return 0
    fi
  done
}

# The manifest goes last: its presence off-site marks a complete, verified set.
offsite_manifest() {
  [ -n "$REMOTE_PATH" ] && [ "$OFFSITE_STATUS" = "verified" ] || return 0
  if upload_verified "$MANIFEST"; then
    log "INFO: manifest copied offsite and verified: ${REMOTE_PATH}/$(basename -- "$MANIFEST")"
    return 0
  fi
  # An unverified manifest must not mark the remote set as complete.
  remote deletefile "${REMOTE_PATH}/$(basename -- "$MANIFEST")" 2>/dev/null || true
  offsite_fail "offsite copy or verification failed for the manifest"
  tail -n 3 "$TMP_DIR/rclone-copy.err" 2>/dev/null || true
  write_manifest
}
