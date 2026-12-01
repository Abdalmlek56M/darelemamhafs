# shellcheck shell=bash
# JSON helpers and the manifest writer for dar-backup (sourced, never executed).
# shellcheck disable=SC2154

json_escape() {
  local value="${1-}"
  value="${value//\\/\\\\}"
  value="${value//\"/\\\"}"
  value="${value//$'\n'/\\n}"
  value="${value//$'\r'/\\r}"
  value="${value//$'\t'/\\t}"
  printf '%s' "$value"
}

json_string_or_null() {
  if [ -n "${1:-}" ]; then
    printf '"%s"' "$(json_escape "$1")"
  else
    printf 'null'
  fi
}

json_number_or_null() {
  case "${1:-}" in
    ''|*[!0-9]*) printf 'null' ;;
    *) printf '%s' "$1" ;;
  esac
}

write_manifest() {
  local finished_at tmp_manifest
  finished_at="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
  tmp_manifest="$MANIFEST.tmp.$$"
  {
    printf '{\n'
    printf '  "schema_version": 1,\n'
    printf '  "status": %s,\n' "$(json_string_or_null "$FINAL_STATUS")"
    printf '  "started_at": %s,\n' "$(json_string_or_null "$STARTED_AT")"
    printf '  "finished_at": %s,\n' "$(json_string_or_null "$finished_at")"
    printf '  "hostname": %s,\n' "$(json_string_or_null "$HOST_NAME")"
    printf '  "database": %s,\n' "$(json_string_or_null "$DATABASE_NAME")"
    printf '  "file": %s,\n' "$(json_string_or_null "$(basename -- "$FILE")")"
    printf '  "size_bytes": %s,\n' "$(json_number_or_null "$SIZE_BYTES")"
    printf '  "sha256": %s,\n' "$(json_string_or_null "$SHA256")"
    printf '  "toc_entries": %s,\n' "$(json_number_or_null "$TOC_ENTRIES")"
    printf '  "server_version": %s,\n' "$(json_string_or_null "$SERVER_VERSION")"
    printf '  "web_schema_migrations": %s,\n' "$(json_number_or_null "$MIGRATIONS_COUNT")"
    printf '  "verify_restore_list": %s,\n' "$([ "$VERIFY_RESTORE_LIST" = "1" ] && printf true || printf false)"
    printf '  "keep_count": %s,\n' "$BACKUP_KEEP_COUNT"
    printf '  "globals_file": %s,\n' "$(json_string_or_null "$(basename -- "${GLOBALS_FILE:-}")")"
    printf '  "globals_size_bytes": %s,\n' "$(json_number_or_null "$GLOBALS_SIZE")"
    printf '  "globals_sha256": %s,\n' "$(json_string_or_null "$GLOBALS_SHA")"
    printf '  "config_archive": %s,\n' "$(json_string_or_null "$CONFIG_ARCHIVE")"
    printf '  "media_dirs": [%s],\n' "$MEDIA_FILES_JSON"
    printf '  "rclone_remote": %s,\n' "$(json_string_or_null "${RCLONE_REMOTE:-}")"
    printf '  "offsite": {\n'
    printf '    "status": %s,\n' "$(json_string_or_null "$OFFSITE_STATUS")"
    printf '    "uploaded": %s,\n' "$([ "$OFFSITE_UPLOADED" = "1" ] && printf true || printf false)"
    printf '    "encrypted": %s,\n' "$(json_string_or_null "$OFFSITE_ENCRYPTED")"
    printf '    "verified": %s,\n' "$(json_string_or_null "$OFFSITE_VERIFY_MODE")"
    printf '    "size_bytes": %s,\n' "$(json_number_or_null "$REMOTE_SIZE")"
    printf '    "sha256": %s,\n' "$(json_string_or_null "$REMOTE_SHA")"
    printf '    "error": %s\n' "$(json_string_or_null "$OFFSITE_ERROR")"
    printf '  },\n'
    printf '  "warnings": [%s]\n' "$WARNINGS_JSON"
    printf '}\n'
  } >"$tmp_manifest" 2>/dev/null || fail "cannot write manifest: $MANIFEST"
  mv -f -- "$tmp_manifest" "$MANIFEST" || fail "cannot move the manifest into place: $MANIFEST"
  log "INFO: manifest written: $MANIFEST"
}
