#!/usr/bin/env bash
# Bundles the configuration and encryption keys needed to rebuild a host, encrypted
# with a passphrase the owner also keeps off the server. Runs as root (ExecStartPre
# of dar-backup.service); dar-backup only ever sees the encrypted file.
# Never source files writable by the service user here.
#
# Restore: openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -pass file:<passphrase-file> \\
#            -in config.tar.gz.enc | tar -xzf - -C <empty-directory>
set -euo pipefail
umask 077

KEY_FILE="${BACKUP_PASSPHRASE_FILE:-/etc/dar/backup.key}"
OUT_DIR="${BACKUP_SECRETS_DIR:-/var/lib/dar-backup-secrets}"
GROUP="${BACKUP_SECRETS_GROUP:-dar}"
FILES="${BACKUP_SECRET_FILES:-/etc/dar/legacy.env /etc/dar/api.env /etc/dar/meet.env /etc/dar/backup.env /etc/dar/healthcheck.env /etc/dar/restore-drill.env /opt/dar/deploy/.env}"
KEY_DIRS="${BACKUP_KEY_DIRS:-/var/lib/dar/keys}"
OUT="$OUT_DIR/config.tar.gz.enc"

note() { printf 'dar-backup-secrets: %s\n' "$*" >&2; }

if [ ! -s "$KEY_FILE" ]; then
  note "WARN: no passphrase in $KEY_FILE; configuration and keys are not bundled."
  exit 0
fi

paths=()
for item in $FILES $KEY_DIRS; do
  if [ -e "$item" ]; then paths+=("${item#/}"); else note "not present, skipped: $item"; fi
done
[ "${#paths[@]}" -gt 0 ] || { note "ERROR: nothing to bundle."; exit 1; }

mkdir -p -- "$OUT_DIR"
chmod 750 -- "$OUT_DIR"
chgrp "$GROUP" "$OUT_DIR"
trap 'rm -f -- "$OUT.tmp"' EXIT
tar -C / -czf - -- "${paths[@]}" \
  | openssl enc -aes-256-cbc -pbkdf2 -iter 200000 -salt -pass "file:$KEY_FILE" -out "$OUT.tmp"
chmod 640 -- "$OUT.tmp"
chgrp "$GROUP" "$OUT.tmp"
mv -f -- "$OUT.tmp" "$OUT"
note "encrypted bundle written: $OUT (${#paths[@]} paths)"
