# shellcheck shell=bash
# Retention keeps the last BACKUP_KEEP_COUNT verified backups; nothing is deleted
# by age alone (sourced by dar-backup).
# shellcheck disable=SC2154

# Failed/unverified dumps are kept for investigation.
prune_local_backups() {
  local kept=0 manifest stamp
  while IFS= read -r manifest; do
    [ -f "$manifest" ] || continue
    stamp="${manifest##*/dar-}"
    stamp="${stamp%.manifest.json}"
    grep -q '"status": "success"' "$manifest" 2>/dev/null || continue
    kept=$((kept + 1))
    [ "$kept" -gt "$BACKUP_KEEP_COUNT" ] || continue
    rm -f -- "$DIR/dar-$stamp.dump" "$manifest" "$DIR/globals-$stamp.sql" \
      "$DIR/config-$stamp.tar.gz" "$DIR/config-$stamp.tar.gz.enc" 2>/dev/null || true
    rm -f -- "$DIR"/media-"$stamp"-*.tar.gz 2>/dev/null || true
    log "INFO: retention deleted verified backup $stamp (newer verified count=$((kept - 1)))"
  done < <(ls -1 "$DIR"/dar-*.manifest.json 2>/dev/null | sort -r)
}

remote_stamp_of() { # <file name> -> backup stamp, empty for unrelated files
  printf '%s\n' "$1" | sed -nE \
    's/^(dar|globals|config|media)-([0-9]{8}-[0-9]{6})(\.dump|\.manifest\.json|\.sql|\.tar\.gz(\.enc)?|-.*\.tar\.gz)$/\2/p'
}

# Runs only after this run was proven off-site, and decides from the remote
# inventory alone: a complete set has both its dump and its manifest there.
prune_remote_backups() {
  [ -n "$REMOTE_PATH" ] && [ "$OFFSITE_STATUS" = "verified" ] && [ "$FINAL_STATUS" = "success" ] || return 0
  local listing="$TMP_DIR/remote-files.txt" stamp name oldest_kept
  local complete=()
  if ! remote lsf "${REMOTE_PATH}/" --files-only >"$listing" 2>/dev/null; then
    log "WARN: offsite retention could not list remote files."
    return 0
  fi
  if ! grep -qxF "dar-$STAMP.manifest.json" "$listing"; then
    log "WARN: offsite retention skipped: this backup is not in the remote listing."
    return 0
  fi
  while IFS= read -r stamp; do
    if grep -qxF "dar-$stamp.dump" "$listing"; then complete+=("$stamp"); fi
  done < <(sed -nE 's/^dar-([0-9]{8}-[0-9]{6})\.manifest\.json$/\1/p' "$listing" | sort -r)
  [ "${#complete[@]}" -gt "$BACKUP_KEEP_COUNT" ] || return 0
  oldest_kept="${complete[$((BACKUP_KEEP_COUNT - 1))]}"
  while IFS= read -r name; do
    stamp="$(remote_stamp_of "$name")"
    [ -n "$stamp" ] && [[ "$stamp" < "$oldest_kept" ]] || continue
    if remote deletefile "${REMOTE_PATH}/${name}" 2>/dev/null; then
      log "INFO: offsite retention deleted $name"
    else
      log "WARN: offsite retention could not delete $name"
    fi
  done <"$listing"
}
