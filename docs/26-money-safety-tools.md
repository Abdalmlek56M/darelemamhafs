# 26. Money safety tools (Wave 5)

Five tools protect the money while the legacy backend is retired. All are read only on the data they inspect.

| Tool | Question it answers | Where |
|---|---|---|
| Money snapshot and reconciliation | Do all sums add up, and what did a write move (in cents)? | `tests/finance/money-reconcile.mjs`, `tests/finance/money-snapshot.sql` |
| Write parity | Do the legacy and the new host store the same money rows and audit rows after the same write? | `tests/parity/run-writes.mjs` (final state hashed row by row) |
| Concurrency tests | Do twenty identical POSTs make one row, can parallel payments overpay, is a double void one void? | `tests/Dar.IntegrationTests/Finance` |
| Restore drill | Does a dump restore with the same row counts, money sums and row digests? | `deploy/restore-drill.sh` |
| Shadow compare | Do the same recorded reads answer the same on both hosts? | `tests/shadow/shadow-compare.mjs` |
| nginx revert | Can the Wave 5 switch be turned off with one command and verified both ways? | `y5-stg-nginx5.sh wave5-off` (staging script, template `deploy/nginx/wave5-routes.tpl.conf`) |

## Money reconciliation

```
PGHOST=... PGDATABASE=... node tests/finance/money-reconcile.mjs snapshot pg before.json
# ... do the write flow ...
node tests/finance/money-reconcile.mjs snapshot pg after.json
node tests/finance/money-reconcile.mjs diff before.json after.json     # what moved, per student, month and teacher, in cents
node tests/finance/money-reconcile.mjs check after.json                 # sums add up, no anomaly
node tests/finance/money-reconcile.mjs same a.json b.json [--rows]      # two snapshots must be identical
```

The session is `default_transaction_read_only=on`, so the tool cannot change a row. Anomalies it reports: an overpaid charge, a live
payment on a void charge, two open charges for one enrollment and month, a repeated idempotency key, a negative amount.

## Restore drill

```
deploy/restore-drill.sh <source-db> [out-dir]
```

It dumps the source (`pg_dump -Fc`), verifies the listing, snapshots the source, restores into a new `dar_drill_<stamp>` database,
snapshots it, compares every table count, every money sum and every row digest, and drops the scratch database (also on failure).
The dump stays in `out-dir` with mode 0600 because it holds student data: move it to the backup location or delete it.
On production, run it only with the owner's go (it reads the live database); it never writes to it.

## Shadow compare

```
DAR_SHADOW_COOKIE='name=value' node tests/shadow/shadow-compare.mjs --legacy http://127.0.0.1:6180 --new http://127.0.0.1:6181 --list reads.txt
```

One `GET /path` per line. Anything but GET is refused. The cookie comes from the environment and is never printed. Differences are
listed per JSON path; `--ignore key1,key2` skips fields that legitimately change per request.

## Reverting the Wave 5 switch on staging

```
y5-stg-nginx5.sh wave5-off     # removes the include, restores the saved wave1 routes, nginx -t, reload
y5-stg-nginx5.sh probe         # which host answers each wave 5 list route (X-Dar-Route)
```
