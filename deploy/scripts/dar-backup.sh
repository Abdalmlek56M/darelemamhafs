#!/usr/bin/env bash
# Dar daily PostgreSQL backup.
#
# Pipeline: pg_dump (custom format) -> integrity checks (pg_restore --list + SHA-256)
#           -> JSON manifest (same directory) -> offsite copy + remote verification (rclone)
#           -> local/offsite retention.
#
# A single-instance lock prevents overlapping runs. Any failure exits non-zero, keeps the
# local dump (previous behaviour) and, when possible, writes the manifest with status=failed.
#
# Run (manual):  sudo bash deploy/scripts/dar-backup.sh
# Installed as:  /usr/local/bin/dar-backup (systemd units dar-backup.service + dar-backup.timer)
#
# Backward compatible environment (same file and keys as the previous script):
#   PG*                    standard libpq variables (usually from /etc/dar/backup.env)
#   RCLONE_CONFIG          rclone config path (default /var/lib/dar/rclone/rclone.conf)
#   RCLONE_REMOTE          offsite remote root, e.g. gdrive:dar-backups (empty = disabled)
# Optional tuning:
#   BACKUP_ENV_FILE        env file path (default /etc/dar/backup.env)
#   BACKUP_DIR             local dump directory (default /var/lib/dar/backups/db)
#   BACKUP_KEEP_COUNT      verified backups kept locally and off-site (default 30)
#   VERIFY_RESTORE_LIST    1 = verify with pg_restore --list (default 1)
#   RCLONE_DEST_SUBDIR     sub-directory under RCLONE_REMOTE (default dar/db)
#   BACKUP_LOCK_FILE       lock file path (default <BACKUP_DIR>/.dar-backup.lock)

set -euo pipefail

log() {
  local message="$*"
  logger -t dar-backup -- "$message" 2>/dev/null || true
  printf 'dar-backup: %s\n' "$message" >&2
}

fail() {
  log "ERROR: $*"
  exit 1
}

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
LIB_DIR="${BACKUP_LIB_DIR:-$SCRIPT_DIR/lib}"
[ -r "$LIB_DIR/backup-offsite.sh" ] || LIB_DIR=/usr/local/lib/dar/backup
for lib in backup-manifest backup-artifacts backup-offsite backup-retention; do
  [ -r "$LIB_DIR/$lib.sh" ] || fail "missing backup library: $LIB_DIR/$lib.sh (run deploy/setup-host-backup.sh)"
  # shellcheck source=/dev/null
  . "$LIB_DIR/$lib.sh"
done

ENV_FILE="${BACKUP_ENV_FILE:-/etc/dar/backup.env}"
if [ ! -r "$ENV_FILE" ]; then
  fail "backup env file is not readable: $ENV_FILE"
fi
set -a
# shellcheck disable=SC1090
. "$ENV_FILE"
set +a

DIR="${BACKUP_DIR:-/var/lib/dar/backups/db}"
VERIFY_RESTORE_LIST="${VERIFY_RESTORE_LIST:-1}"
RCLONE_CONFIG_FILE="${RCLONE_CONFIG:-/var/lib/dar/rclone/rclone.conf}"
RCLONE_DEST_SUBDIR="${RCLONE_DEST_SUBDIR:-dar/db}"
LOCK_FILE="${BACKUP_LOCK_FILE:-$DIR/.dar-backup.lock}"
DATABASE_NAME="${PGDATABASE:?PGDATABASE must be set to the database to back up}"
HOST_NAME="$(hostname 2>/dev/null || printf 'unknown')"

case "$VERIFY_RESTORE_LIST" in
  0|1) ;;
  *) fail "VERIFY_RESTORE_LIST must be 0 or 1 (got '$VERIFY_RESTORE_LIST')" ;;
esac

# FINAL 0.9: backups cover more than table data, and retention keeps verified copies only.
BACKUP_KEEP_COUNT="${BACKUP_KEEP_COUNT:-30}"
BACKUP_GLOBALS_ENABLED="${BACKUP_GLOBALS_ENABLED:-1}"
BACKUP_CONFIG_ENABLED="${BACKUP_CONFIG_ENABLED:-1}"
BACKUP_SECRETS_BUNDLE="${BACKUP_SECRETS_BUNDLE:-/var/lib/dar-backup-secrets/config.tar.gz.enc}"
BACKUP_SECRETS_MAX_AGE_MINUTES="${BACKUP_SECRETS_MAX_AGE_MINUTES:-1560}"
BACKUP_MEDIA_ENABLED="${BACKUP_MEDIA_ENABLED:-1}"
BACKUP_MEDIA_DIRS="${BACKUP_MEDIA_DIRS:-/var/lib/dar/media/uploads}"
case "$BACKUP_KEEP_COUNT" in
  ''|*[!0-9]*) fail "BACKUP_KEEP_COUNT must be a positive integer (got '$BACKUP_KEEP_COUNT')" ;;
esac
if [ "$BACKUP_KEEP_COUNT" -lt 1 ]; then
  fail "BACKUP_KEEP_COUNT must be at least 1"
fi
BACKUP_REQUIRED_TABLES="${BACKUP_REQUIRED_TABLES:-app_users students teachers circles circle_enrollments monthly_charges payments teacher_attendance student_attendance circle_schedule_slots}"

mkdir -p -- "$DIR" 2>/dev/null || fail "cannot create backup directory: $DIR"

TMP_DIR="$(mktemp -d "${TMPDIR:-/tmp}/dar-backup.XXXXXX")" || fail "cannot create a temporary directory"
LOCK_DIR=""
cleanup() {
  rm -rf -- "$TMP_DIR" 2>/dev/null || true
  if [ -n "$LOCK_DIR" ]; then
    rmdir -- "$LOCK_DIR" 2>/dev/null || true
  fi
}
trap cleanup EXIT

# ---- single-instance lock (flock when available, mkdir fallback) ----
if command -v flock >/dev/null 2>&1; then
  if ! : >"$LOCK_FILE" 2>/dev/null; then
    fail "cannot create lock file: $LOCK_FILE"
  fi
  exec 9>"$LOCK_FILE"
  if ! flock -n 9; then
    log "WARN: another dar-backup run is already active; skipping this run."
    exit 0
  fi
else
  LOCK_DIR="$DIR/.dar-backup.lock.d"
  if ! mkdir -- "$LOCK_DIR" 2>/dev/null; then
    log "WARN: another dar-backup run is already active (mkdir lock); skipping this run."
    exit 0
  fi
fi

STAMP="$(date +%Y%m%d-%H%M%S)"
FILE="$DIR/dar-$STAMP.dump"
MANIFEST="$DIR/dar-$STAMP.manifest.json"
STARTED_AT="$(date -u +%Y-%m-%dT%H:%M:%SZ)"

log "INFO: starting backup stamp=$STAMP database=$DATABASE_NAME dir=$DIR"

if ! pg_dump -Fc -f "$FILE" 2>"$TMP_DIR/pg_dump.err"; then
  rm -f -- "$FILE" 2>/dev/null || true
  tail -n 3 "$TMP_DIR/pg_dump.err" 2>/dev/null || true
  fail "pg_dump failed; the partial dump was removed."
fi
log "INFO: pg_dump finished: $FILE"

# ---- integrity verification ----
TOC_ENTRIES=""
VERIFY_NOTE="skipped"
if [ "$VERIFY_RESTORE_LIST" = "1" ]; then
  if ! command -v pg_restore >/dev/null 2>&1; then
    fail "pg_restore is required when VERIFY_RESTORE_LIST=1"
  fi
  LIST_FILE="$TMP_DIR/toc.txt"
  if ! pg_restore --list "$FILE" >"$LIST_FILE" 2>"$TMP_DIR/pg_restore.err"; then
    tail -n 3 "$TMP_DIR/pg_restore.err" 2>/dev/null || true
    fail "pg_restore --list rejected the new dump."
  fi
  TOC_ENTRIES="$(sed -n 's/^;[[:space:]]*TOC Entries:[[:space:]]*//p' "$LIST_FILE" | head -n 1 | tr -d '[:space:]' || true)"
  case "$TOC_ENTRIES" in
    ''|*[!0-9]*) TOC_ENTRIES="$(grep -cv '^;' "$LIST_FILE" 2>/dev/null || printf '0')" ;;
  esac
  case "$TOC_ENTRIES" in
    ''|*[!0-9]*) TOC_ENTRIES="0" ;;
  esac
  if [ "$TOC_ENTRIES" -le 0 ]; then
    fail "pg_restore --list returned zero TOC entries; the dump is not usable."
  fi
  VERIFY_NOTE="pg_restore --list ok ($TOC_ENTRIES entries)"
  missing_tables=""
  for table in $BACKUP_REQUIRED_TABLES; do
    if ! grep -Eq "^[0-9]+; [0-9]+ [0-9]+ TABLE DATA public $table( |$)" "$LIST_FILE"; then missing_tables="${missing_tables:+$missing_tables,}$table"; fi
  done
  if [ -n "$missing_tables" ]; then fail "backup is missing TABLE DATA for: $missing_tables"; fi
  VERIFY_NOTE="pg_restore --list + TABLE DATA ok ($TOC_ENTRIES entries, $(printf '%s' "$BACKUP_REQUIRED_TABLES" | wc -w) required tables)"
  log "INFO: $VERIFY_NOTE"
fi

SIZE_BYTES="$(stat -c %s "$FILE" 2>/dev/null || printf '')"
case "$SIZE_BYTES" in
  ''|*[!0-9]*) fail "cannot read dump size: $FILE" ;;
esac
if [ "$SIZE_BYTES" -le 0 ]; then
  fail "dump file is empty: $FILE"
fi
SHA256="$(sha256sum "$FILE" 2>"$TMP_DIR/sha256.err" | awk '{print $1}')" || fail "sha256sum failed"
case "$SHA256" in
  *[!0-9a-f]*) fail "sha256sum produced an unexpected digest: '$SHA256'" ;;
esac
if [ "${#SHA256}" -ne 64 ]; then
  fail "sha256sum produced an unexpected digest length."
fi
log "INFO: dump verified size=${SIZE_BYTES}B sha256=$SHA256"

# ---- database metadata (best effort; never invalidates a verified dump) ----
SERVER_VERSION=""
MIGRATIONS_COUNT=""
METADATA_WARNING=""
if command -v psql >/dev/null 2>&1; then
  SERVER_VERSION="$(psql -tAc "SHOW server_version" 2>"$TMP_DIR/psql.err" | head -n 1 | tr -d '[:space:]' || true)"
  MIGRATIONS_COUNT="$(psql -tAc "SELECT count(*) FROM web_schema_migrations" 2>/dev/null | tr -d '[:space:]' || true)"
  case "$MIGRATIONS_COUNT" in
    ''|*[!0-9]*) MIGRATIONS_COUNT="$(psql -tAc "SELECT count(*) FROM schema_migrations" 2>/dev/null | tr -d '[:space:]' || true)" ;;
  esac
  case "$MIGRATIONS_COUNT" in
    ''|*[!0-9]*) MIGRATIONS_COUNT=""; METADATA_WARNING="migrations ledger table not found" ;;
  esac
else
  METADATA_WARNING="psql not found"
fi
if [ -z "$SERVER_VERSION" ]; then
  METADATA_WARNING="${METADATA_WARNING:+$METADATA_WARNING; }server_version unavailable"
fi
if [ -n "$METADATA_WARNING" ]; then
  log "WARN: manifest metadata incomplete: $METADATA_WARNING"
fi

# ---- offsite copy + remote verification ----
FINAL_STATUS="success"
OFFSITE_STATUS="disabled"
OFFSITE_UPLOADED=0
OFFSITE_VERIFY_MODE="none"
OFFSITE_ENCRYPTED="not-checked"
REMOTE_SIZE=""
REMOTE_SHA=""
OFFSITE_ERROR=""
WARNINGS_JSON=""
add_warning() {
  local item
  item="$(json_string_or_null "$1")"
  if [ -z "$WARNINGS_JSON" ]; then
    WARNINGS_JSON="$item"
  else
    WARNINGS_JSON="$WARNINGS_JSON, $item"
  fi
}
if [ "$VERIFY_RESTORE_LIST" != "1" ]; then
  add_warning "pg_restore --list verification disabled"
fi
if [ -n "$METADATA_WARNING" ]; then
  add_warning "$METADATA_WARNING"
fi

# ---- globals, encrypted config bundle and media ----
GLOBALS_FILE=""
GLOBALS_SHA=""
GLOBALS_SIZE=""
CONFIG_ARCHIVE=""
MEDIA_FILES_JSON=""
EXTRA_FILES=()
backup_globals
backup_config_bundle
backup_media

REMOTE_PATH=""
offsite_copy
write_manifest
offsite_manifest

prune_local_backups
prune_remote_backups

if [ "$FINAL_STATUS" = "success" ]; then
  log "INFO: backup completed successfully."
  exit 0
fi

log "ERROR: backup incomplete; the local dump was kept: $FILE (offsite=$OFFSITE_STATUS${OFFSITE_ERROR:+ error=$OFFSITE_ERROR})"
exit 1
