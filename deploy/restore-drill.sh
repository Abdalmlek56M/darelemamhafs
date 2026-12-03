#!/usr/bin/env bash
# Restore drill: proves a dump of a Dar database can be restored AND that no money or row was lost, without touching the source.
#   1. pg_dump -Fc of the source database (read only on the source), pg_restore --list to verify the file
#   2. money snapshot + row count of every table of the source (tests/finance/money-snapshot.sql, read only session)
#   3. restore into a NEW scratch database (dar_drill_<stamp>), snapshot and row counts again
#   4. compare: every table count and every money sum and row digest must be identical (tests/finance/money-reconcile.mjs same --rows)
#   5. drop the scratch database (also when a step fails); the dump stays in the output directory, mode 0600
# usage (on the database host, as a user that may `sudo -n -u postgres`):  deploy/restore-drill.sh <source-db> [out-dir]
# Use on staging any time; on production only with the owner's go (it reads the live database and writes a dump of student data to out-dir).
set -euo pipefail
SRC="${1:?source database name}"; OUT="${2:-/tmp/dar-drill}"
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"; ROOT="$(dirname "$HERE")"
STAMP="$(date +%Y%m%d%H%M%S)"; SCRATCH="dar_drill_$STAMP"
[[ "$SRC" =~ ^[a-zA-Z0-9_]+$ ]] || { echo "bad database name"; exit 2; }
umask 077; install -d -m 0700 "$OUT"
pg() { sudo -n -u postgres env PGOPTIONS="${PGOPTIONS:-}" psql -X -q -t -A -v ON_ERROR_STOP=1 "$@"; }
dropScratch() { sudo -n -u postgres dropdb --if-exists "$SCRATCH" >/dev/null 2>&1 || true; }
trap dropScratch EXIT
counts() { pg -d "$1" -c "select table_name || ' ' || (xpath('/row/c/text()', query_to_xml(format('select count(*) as c from %I.%I', table_schema, table_name), false, true, '')))[1]::text from information_schema.tables where table_schema='public' and table_type='BASE TABLE' order by 1"; }
snapshot() { PGOPTIONS='-c default_transaction_read_only=on' pg -d "$1" <"$ROOT/tests/finance/money-snapshot.sql" >"$2"; }

DUMP="$OUT/drill-$SRC-$STAMP.dump"
(cd /tmp && sudo -n -u postgres pg_dump -Fc -d "$SRC") >"$DUMP"
pg_restore --list "$DUMP" >/dev/null
echo "dump: $DUMP ($(stat -c %s "$DUMP") bytes, listing verified)"
counts "$SRC" >"$OUT/counts-source-$STAMP.txt"; snapshot "$SRC" "$OUT/money-source-$STAMP.json"

sudo -n -u postgres createdb "$SCRATCH"
sudo -n -u postgres pg_restore --no-owner --exit-on-error -d "$SCRATCH" <"$DUMP"
counts "$SCRATCH" >"$OUT/counts-scratch-$STAMP.txt"; snapshot "$SCRATCH" "$OUT/money-scratch-$STAMP.json"

diff "$OUT/counts-source-$STAMP.txt" "$OUT/counts-scratch-$STAMP.txt" && echo "row counts identical: $(wc -l <"$OUT/counts-source-$STAMP.txt") tables, $(awk '{s+=$2} END{print s}' "$OUT/counts-source-$STAMP.txt") rows"
node "$ROOT/tests/finance/money-reconcile.mjs" same "$OUT/money-source-$STAMP.json" "$OUT/money-scratch-$STAMP.json" --rows
dropScratch; trap - EXIT
echo "scratch database $SCRATCH dropped; restore drill PASSED"
