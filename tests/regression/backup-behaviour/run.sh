#!/usr/bin/env bash
# Behaviour tests for the backup and restore-drill scripts with fake PostgreSQL and
# rclone commands. No server, database or network is used.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../../.."
T="$(mktemp -d /tmp/dar-backup-test.XXXXXX)"
trap 'rm -rf -- "$T"' EXIT
mkdir -p "$T/bin" "$T/db" "$T/remote" "$T/media/uploads/receipts" "$T/secrets"
echo receipt >"$T/media/uploads/receipts/a.jpg"

fake() { cat >"$T/bin/$1"; chmod +x "$T/bin/$1"; }
fake logger <<'EOF'
#!/bin/sh
exit 0
EOF
fake pg_dump <<'EOF'
#!/bin/sh
while [ $# -gt 0 ]; do [ "$1" = -f ] && echo dump >"$2"; shift; done
EOF
fake pg_restore <<'EOF'
#!/bin/sh
case " $* " in *" --list "*)
  echo ';     TOC Entries: 20'
  n=3000
  for t in app_users students teachers circles circle_enrollments monthly_charges payments teacher_attendance student_attendance circle_schedule_slots; do
    [ "$t" = "${FAKE_MISSING_TABLE:-}" ] && continue
    n=$((n + 1)); echo "$n; 0 16385 TABLE DATA public $t dar_app"
  done ;;
esac
EOF
fake pg_dumpall <<'EOF'
#!/bin/sh
case " $* " in *" --no-role-passwords "*) ;; *) echo 'permission denied for pg_authid' >&2; exit 1 ;; esac
while [ $# -gt 0 ]; do [ "$1" = -f ] && echo roles >"$2"; shift; done
EOF
fake psql <<'EOF'
#!/bin/sh
if [ -n "${FAKE_METRICS:-}" ]; then echo 'schema|tables|1'; exit 0; fi
case "$*" in *server_version*) echo 17.0 ;; *count*) echo 50 ;; *) [ -z "${FAKE_PSQL_FAIL:-}" ] || exit 3 ;; esac
EOF
# remote "fake:path" maps to $FAKE_REMOTE/path
fake rclone <<'EOF'
#!/usr/bin/env bash
shift 2
map() { printf '%s/%s' "$FAKE_REMOTE" "${1#fake:}"; }
case "$1" in
  config) echo 'type = crypt' ;;
  copy)
    name="$(basename "$2")"
    if [ -n "${FAKE_FAIL_COPY:-}" ] && [[ "$name" == $FAKE_FAIL_COPY ]]; then exit 1; fi
    mkdir -p "$(map "$3")" && cp "$2" "$(map "$3")/$name" ;;
  lsjson) f="$(map "${@: -1}")"; [ -f "$f" ] && echo "[{\"Size\": $(stat -c %s "$f")}]" ;;
  hashsum) sha256sum "$(map "$3")" ;;
  lsf) [ -n "${FAKE_EMPTY_LIST:-}" ] || ls -1 "$(map "$2")" ;;
  deletefile) rm "$(map "$2")" ;;
esac
EOF
export PATH="$T/bin:$PATH" FAKE_REMOTE="$T/remote"
: >"$T/rclone.conf"
echo 'passphrase-for-tests' >"$T/key"
# Native Windows openssl needs a Windows path inside "file:..."; no effect elsewhere.
KEY="$(cygpath -m "$T/key" 2>/dev/null || echo "$T/key")"
echo 'SAMPLE=1' >"$T/sample.env"

ok() { echo "ok - $1"; }
die() { echo "FAIL - $1" >&2; [ ! -f "$T/log" ] || cat "$T/log" >&2; exit 1; }

# ---- encrypted configuration bundle ----
BACKUP_PASSPHRASE_FILE="$KEY" BACKUP_SECRETS_DIR="$T/secrets" BACKUP_SECRETS_GROUP="$(id -g)" \
  BACKUP_SECRET_FILES="$T/sample.env" BACKUP_KEY_DIRS="$T/none" \
  bash deploy/scripts/dar-backup-secrets.sh >"$T/log" 2>&1 || die "secrets bundle"
mkdir "$T/unpack"
openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -pass "file:$KEY" -in "$T/secrets/config.tar.gz.enc" \
  | tar -xzf - -C "$T/unpack"
cmp -s "$T/sample.env" "$T/unpack/${T#/}/sample.env" || die "bundle does not restore the config file"
if tar -tzf "$T/secrets/config.tar.gz.enc" >/dev/null 2>&1; then die "bundle is readable without the passphrase"; fi
ok "config bundle is encrypted and restorable"
BACKUP_PASSPHRASE_FILE="$T/missing" BACKUP_SECRETS_DIR="$T/nokey" bash deploy/scripts/dar-backup-secrets.sh >"$T/log" 2>&1
[ ! -e "$T/nokey/config.tar.gz.enc" ] || die "bundle written without a passphrase"
ok "no passphrase means no bundle and no plaintext"

# ---- backup runs ----
backup() {
  cat >"$T/backup.env" <<EOF
PGDATABASE=zz_test
BACKUP_DIR=$T/db
BACKUP_KEEP_COUNT=2
BACKUP_SECRETS_BUNDLE=$T/secrets/config.tar.gz.enc
BACKUP_MEDIA_DIRS=$T/media/uploads
RCLONE_CONFIG=$T/rclone.conf
RCLONE_REMOTE=fake:root
EOF
  BACKUP_ENV_FILE="$T/backup.env" bash deploy/scripts/dar-backup.sh >"$T/log" 2>&1
}
manifest_check() { # <file> <javascript condition on m>
  node -e 'const m = JSON.parse(require("fs").readFileSync(0, "utf8")); process.exit(eval(process.argv[1]) ? 0 : 1)' "$2" <"$1"
}
seed_set() { # <dir> <stamp>
  : >"$1/dar-$2.dump"
  echo '{ "status": "success" }' >"$1/dar-$2.manifest.json"
}
R="$T/remote/root/dar/db"
mkdir -p "$R"
for stamp in 20200101-000000 20200102-000000 20200103-000000; do seed_set "$R" "$stamp"; done
echo keep >"$R/notes.txt"

FAKE_FAIL_COPY='media-*' backup && die "a failed upload must fail the run"
[ "$(ls "$R"/dar-202001*.dump | wc -l)" -eq 3 ] || die "remote pruned after a failed upload"
ls "$R" | grep -q "dar-$(date +%Y).*manifest" && die "manifest uploaded for an incomplete set"
ok "failed upload deletes nothing off-site"

sleep_for_new_stamp() { local now; now="$(date +%S)"; while [ "$(date +%S)" = "$now" ]; do :; done; }
sleep_for_new_stamp
FAKE_EMPTY_LIST=1 backup || die "run with empty remote listing"
[ "$(ls "$R"/dar-202001*.dump | wc -l)" -eq 3 ] || die "remote pruned from an empty listing"
ok "empty remote listing deletes nothing"

rm -f "$T"/db/*
sleep_for_new_stamp
backup || die "full backup run"
manifest="$(ls "$T"/db/dar-*.manifest.json)"
manifest_check "$manifest" 'm.status === "success" && m.offsite.status === "verified" && m.media_dirs.length === 1 && m.config_archive.endsWith(".enc") && m.globals_file.startsWith("globals-") && m.toc_entries === 20' \
  || die "manifest is not valid or incomplete: $(cat "$manifest")"
ok "full run writes a valid manifest with globals, config and media"
# Complete remote sets are now: two from this test run plus three seeded; keep 2.
[ "$(ls "$R"/dar-202001*.dump 2>/dev/null | wc -l)" -eq 0 ] || die "old remote sets were not pruned"
[ "$(ls "$R"/dar-*.manifest.json | wc -l)" -eq 2 ] || die "remote does not keep exactly 2 complete sets"
[ -f "$R/notes.txt" ] || die "unrelated remote file was deleted"
ok "remote pruning uses the remote inventory and keeps the newest complete sets"

FAKE_MISSING_TABLE=payments backup && die "missing table data must fail"
ok "dump without a required table is rejected"
mv "$T/secrets/config.tar.gz.enc" "$T/secrets/away"
sleep_for_new_stamp
backup || die "run without bundle"
grep -q 'NOT in this backup' "$T/log" || die "missing bundle is not reported"
ok "missing config bundle is reported"

# ---- restore drill fails explicitly ----
fake sudo <<'EOF'
#!/bin/sh
[ "$1" = -u ] && shift 2
exec "$@"
EOF
for name in createdb dropdb chown; do printf '#!/bin/sh\nexit 0\n' | fake "$name"; done
drill() {
  RESTORE_DRILL_PROD_DB=zz_live RESTORE_DRILL_APP_DIR="$T/none" RESTORE_DRILL_SKIP_APP=1 \
    bash deploy/scripts/restore-drill.sh "$(ls "$T"/db/dar-*.dump | tail -1)" >"$T/log" 2>&1
}
FAKE_PSQL_FAIL=1 drill && die "drill must fail when a check query fails"
grep -q 'FAIL' "$T/log" || die "drill failure is silent"
ok "restore drill fails when the database checks fail"

# Installed layout: the script alone in a bin directory, SQL files in the share directory.
mkdir -p "$T/installed/bin" "$T/installed/share"
cp deploy/scripts/restore-drill.sh "$T/installed/bin/dar-restore-drill"
cp deploy/scripts/restore-drill-metrics.sql deploy/sql/restore-verify.sql "$T/installed/share/"
FAKE_METRICS=1 RESTORE_DRILL_PROD_DB=zz_live RESTORE_DRILL_APP_DIR="$T/none" RESTORE_DRILL_SKIP_APP=1   RESTORE_DRILL_SHARE_DIR="$T/installed/share" bash "$T/installed/bin/dar-restore-drill"   "$(ls "$T"/db/dar-*.dump | tail -1)" >"$T/log" 2>&1 || die "installed restore drill"
grep -q 'APP_ROLE_CHECK=OK' "$T/log" || die "restore drill skipped the application role check"
ok "installed restore drill runs and checks the application role"

echo '{"suite":"backup-behaviour","ok":true}'
