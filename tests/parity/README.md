# Parity harness

Proves that a route moved from the legacy backend to the new host answers exactly the same.
Part of the legacy retirement plan (Wave 0). Source only here; live runs happen on a host that
has PostgreSQL and the two published apps (the same place `tests/run-regression.sh` runs).

## Pieces

| File | Job |
|---|---|
| `extract-routes.mjs` | Writes `docs/route-catalog.json` and `.md`: every route of both hosts. `--check` fails when stale. |
| `cases/*.mjs` | One request per case, answered for several roles (`owner`, `finance`, `supervisor`, `anonymous`). Reads only, unless the case sets `writes: true` and lists `tables`. |
| `golden/*.json` | The legacy answer per case and role, normalised. Kept after the legacy code is deleted, so they stay the oracle. |
| `lib/normalize.mjs` | uuids numbered by first appearance, timestamps and volatile keys replaced, cookie values never stored. |
| `lib/compare.mjs` | Status, selected headers, JSON structure and values. `shapeOnly` compares types and keys only. |
| `lib/parity-run.mjs` | `record`, `replay` (golden against a host) and `compare` (host A against host B, live). |
| `lib/table-dump.mjs` | Raw row dump of the tables a writing case changes. |
| `lib/row-normalizer.mjs` | Makes two databases comparable: drops times, turns generated codes into placeholders, numbers the ids the write created. |
| `lib/write-parity.mjs` | Sends a write case to both hosts, compares the answers and what each request did to the rows (audit rows included). |
| `write-cases/*.mjs` | The writing cases (circles, schedule slots, ...), run in file order on the same two databases. |
| `run-writes.mjs` | Write parity entry point (below). |
| `fixtures/zz-seed.sql` | The ZZ school (teachers, circles, charges, payments, expenses, attendance, a saved report, one scope row) applied by `seed`, so money values are not zero. |
| `run-parity.mjs` | Command line. |

## Modes

```
node tests/parity/run-parity.mjs check                      # no network: cases, goldens, catalog agree
node tests/parity/run-parity.mjs seed                       # role accounts on the legacy host + the ZZ fixture
node tests/parity/run-parity.mjs record  --target legacy    # write goldens
node tests/parity/run-parity.mjs replay  --target new       # golden against the new host
node tests/parity/run-parity.mjs compare --a legacy --b new # two live hosts
```

Environment: `DAR_PARITY_LEGACY_URL`, `DAR_PARITY_NEW_URL`, `DAR_PARITY_PASSWORD`,
`DAR_PARITY_SETUP_TOKEN` (seed only), `DAR_TEST_DATABASE`. The database name must match
`dar_reg_parity_*` and every URL must be loopback; anything else exits with code 2 before a request
is sent (`tests/lib` guard). Never point it at production data: clone `dar_reg_baseline_*`.

## Adding a route to the parity run

1. Add a case in `cases/<area>.mjs` (the route must exist in the legacy catalog; `check` verifies).
2. `record --target legacy`, review the golden, commit it.
3. `replay --target new` must print `n/n cases match`. Volatile fields: `ignoreKeys` (any depth) or
   `ignorePaths` (`$.rows[].score`).
4. Writing routes: add a case to `write-cases/` with `writes: true` and `tables: [...]` (optional `setupSql` runs on both
   databases first). `run-writes.mjs` needs two databases that are clones of one seeded database:
   `DAR_PARITY_DB_LEGACY` (legacy host) and `DAR_PARITY_DB_NEW` (new host), both `dar_reg_parity_*`. The regression stage
   `parity-writes` does it all: seeds the role accounts and the ZZ fixture on A, clones A to B, starts one host on each,
   and prints one line per case (`ok 201 rows+ circle-create`). A case passes when the answers match AND the rows each
   request added or removed (and the audit rows) match. Cases that are refused (401/403/409...) must change nothing.

The unit suite is `tests/regression/parity-harness` (no database); it also runs `check`.
