#!/usr/bin/env bash
# READ-ONLY check of the media store against the database (receipts, avatars, logo). Changes nothing.
# usage: verify-media-files.sh <media-root> <psql-args...>      e.g. verify-media-files.sh /var/lib/dar/media/uploads -d dar
# Prints, and fails (exit 1) when any of these is wrong:
#   * a row whose file path points at a missing file
#   * a file that does not hash (SHA-256) to the name it is stored under
#   * a row that still keeps the old database bytes AND a file path whose name is not the hash of those bytes
# And reports how many rows still keep their picture only in the old database column (they migrate on first read, or by
# POST /api/admin/media/backfill). Run it before and after switching a host, with the same <media-root> both hosts use.
set -uo pipefail
ROOT="${1:?media root}"; shift
# VERIFY_PSQL overrides the psql command (for a host where the files belong to the app user but the database needs another one: VERIFY_PSQL="sudo -n -u postgres psql").
Q() { ${VERIFY_PSQL:-psql} "$@" -X -A -t -F "|" -c "$QUERY"; }
bad=0; checked=0

QUERY="SELECT 'receipts', receipt_file_path, encode(sha256(receipt_data),'hex') FROM payments WHERE receipt_file_path IS NOT NULL
UNION ALL SELECT 'avatars', avatar_file_path, encode(sha256(avatar_data),'hex') FROM app_users WHERE avatar_file_path IS NOT NULL
UNION ALL SELECT 'logos', logo_file_path, encode(sha256(logo_data),'hex') FROM school_settings WHERE logo_file_path IS NOT NULL;"
rows="$(Q "$@")" || { echo "the database query failed; nothing was checked"; exit 2; }
while IFS='|' read -r kind path legacy_hash; do
  [ -n "$path" ] || continue
  checked=$((checked + 1))
  case "$path" in /*|*..*) echo "UNSAFE path ($kind): $path"; bad=$((bad + 1)); continue ;; esac
  stem="$(basename "$path")"; stem="${stem%.*}"
  if [ ! -f "$ROOT/$path" ]; then echo "MISSING file ($kind): $path"; bad=$((bad + 1)); continue; fi
  actual="$(sha256sum "$ROOT/$path" | cut -d' ' -f1)"
  if [ "$actual" != "$stem" ]; then echo "HASH MISMATCH ($kind): $path is $actual"; bad=$((bad + 1)); fi
  if [ -n "$legacy_hash" ] && [ "$legacy_hash" != "$stem" ]; then echo "OLD BYTES DIFFER ($kind): $path vs database bytes $legacy_hash"; bad=$((bad + 1)); fi
done <<<"$rows"

QUERY="SELECT 'pending-receipts', count(*) FROM payments WHERE receipt_data IS NOT NULL AND receipt_file_path IS NULL
UNION ALL SELECT 'pending-avatars', count(*) FROM app_users WHERE avatar_data IS NOT NULL AND avatar_file_path IS NULL
UNION ALL SELECT 'pending-logos', count(*) FROM school_settings WHERE logo_data IS NOT NULL AND logo_file_path IS NULL;"
pending="$(Q "$@")" || { echo "the database query failed"; exit 2; }
echo "$pending" | tr '|' ' '
echo "files checked: $checked, problems: $bad"
[ "$bad" -eq 0 ]
