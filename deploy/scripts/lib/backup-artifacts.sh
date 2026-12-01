# shellcheck shell=bash
# Artifacts that travel with the database dump: cluster globals, the encrypted
# configuration/key bundle and media archives (sourced by dar-backup).
# shellcheck disable=SC2034,SC2154

append_json() { # <variable name> <string>
  local -n target_list="$1"
  target_list="${target_list:+$target_list, }$(json_string_or_null "$2")"
}

backup_globals() {
  [ "$BACKUP_GLOBALS_ENABLED" = "1" ] || return 0
  GLOBALS_FILE="$DIR/globals-$STAMP.sql"
  # Role passwords need superuser rights; they are restored from deploy/.env instead.
  if ! pg_dumpall --globals-only --no-role-passwords -f "$GLOBALS_FILE" 2>"$TMP_DIR/globals.err"; then
    rm -f -- "$GLOBALS_FILE" 2>/dev/null || true
    tail -n 3 "$TMP_DIR/globals.err" 2>/dev/null || true
    fail "pg_dumpall --globals-only failed."
  fi
  GLOBALS_SIZE="$(stat -c %s "$GLOBALS_FILE" 2>/dev/null || printf '')"
  case "$GLOBALS_SIZE" in
    ''|*[!0-9]*) fail "cannot read globals size: $GLOBALS_FILE" ;;
  esac
  GLOBALS_SHA="$(sha256sum "$GLOBALS_FILE" 2>/dev/null | awk '{print $1}' || true)"
  EXTRA_FILES+=("$GLOBALS_FILE")
  log "INFO: globals written: $GLOBALS_FILE (${GLOBALS_SIZE}B)"
}

# Only the bundle already encrypted by dar-backup-secrets (root) is copied.
backup_config_bundle() {
  [ "$BACKUP_CONFIG_ENABLED" = "1" ] || return 0
  if [ ! -r "$BACKUP_SECRETS_BUNDLE" ] \
    || [ -z "$(find "$BACKUP_SECRETS_BUNDLE" -mmin "-$BACKUP_SECRETS_MAX_AGE_MINUTES" 2>/dev/null)" ]; then
    add_warning "configuration and keys are NOT in this backup: no fresh encrypted bundle"
    log "WARN: configuration and keys are NOT in this backup (see dar-backup-secrets)."
    return 0
  fi
  local target="$DIR/config-$STAMP.tar.gz.enc"
  cp -- "$BACKUP_SECRETS_BUNDLE" "$target" || fail "cannot copy the encrypted configuration bundle"
  chmod 600 -- "$target" 2>/dev/null || true
  CONFIG_ARCHIVE="$(basename -- "$target")"
  EXTRA_FILES+=("$target")
  log "INFO: encrypted configuration bundle added: $target"
}

backup_media() {
  [ "$BACKUP_MEDIA_ENABLED" = "1" ] || return 0
  local media_dir media_tar
  for media_dir in $BACKUP_MEDIA_DIRS; do
    if [ ! -d "$media_dir" ]; then
      add_warning "media directory not found: $media_dir"
      log "WARN: media directory not found: $media_dir"
      continue
    fi
    media_tar="$DIR/media-$STAMP-$(printf '%s' "$media_dir" | sed 's|/|_|g').tar.gz"
    if ! tar -C "$(dirname -- "$media_dir")" --exclude='*.tmp' -czf "$media_tar" "$(basename -- "$media_dir")" 2>"$TMP_DIR/media-tar.err" \
      || ! tar -tzf "$media_tar" >/dev/null 2>&1; then
      fail "cannot archive media directory: $media_dir"
    fi
    EXTRA_FILES+=("$media_tar")
    append_json MEDIA_FILES_JSON "$media_dir"
    log "INFO: media archived: $media_tar"
  done
}
