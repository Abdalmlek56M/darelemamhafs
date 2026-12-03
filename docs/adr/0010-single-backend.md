# ADR-0010 — Single backend: Dar.Api serves everything, the legacy host is retired

**Status:** Proposed — implemented on staging (Wave 7); production cutover prepared, not executed
**Date:** 3 Dec 2026
**Decider:** owner go required for the production cutover (see the plan in the notes: `LEGACY-RETIREMENT-PLAN.md`, cutover section)
**Related:** supersedes ADR-0006 (admin cookie bridge) and ADR-0008 (slim admin cookie) as the live mechanism; their text stays as history.

## Context

Since ADR-0006 two processes ran side by side: the legacy host (`backend/DarEltahfeez.Api`, port 5080) and the modular host
(`Dar.Api`, port 5081). nginx routed route classes to one or the other (the strangler, waves 1-6), and the new host read the
legacy admin cookie through a bridge scheme. Waves 1-6 moved every business route. Wave 7 moves the last pieces: sign-in,
sign-out, session (`me`), first-admin setup, auth config, own-password change, cookie issuance (remember me), the sign-in
rate limits, the lockout and the constant-cost unknown-user check, plus the one background job only the legacy host ran
(trash auto-purge).

## Decision

1. `Dar.Api` issues and reads the `DarEltahfeez.Admin` cookie itself (same Data Protection key ring and application name,
   same purpose strings, same slim ticket). A cookie issued by either host is valid on the other, in both directions.
   Proven on staging with one shared database: sign in on one host, `me` on the other, logout everywhere.
2. Password hashes stay `pbkdf2-sha256$210000` (byte compatible, no rehash, no migration). Unknown-user logins still pay the
   same hashing cost. Lockout, failed-attempt counters, audit rows and every Arabic message and status code are unchanged.
3. Logout-everywhere (revoking all sessions of the account) and the password-change session end are kept.
4. nginx serves the SPA as static files; `/api`, `/health`, SignalR/meet paths go to port 5081 only. The `dar_auth` limit
   (5 requests per minute per address, burst 10) is repeated on the exact locations, because exact locations do not inherit the
   prefix block's limit.
5. The legacy unit `dar-legacy` is stopped by its exact name after nginx stops naming port 5080, then `backend/` is removed
   in a separate repository change after a soak period.

## Not ported in Wave 7 (honest list)

Whatever the route catalog still lists as legacy-only (`docs/route-catalog.md`) blocks step 5: the repository script refuses
to remove `backend/` while that count is not 0. At the time of writing the backups export and notifications routes are in that
list unless a later change ports them.

## Consequences

- One process, one deploy, one health check, one set of logs. Rollback of the nginx switch is a file restore; the cookie is
  shared, so nobody is signed out by a rollback.
- Configuration that only the legacy host carried must exist for `Dar.Api`: `Auth__SetupToken`, the Turnstile keys and
  `ExpectedHostname`, `Media__RootPath`, `Trash__AutoPurge__Enabled=true`. The cutover preflight checks key names only.
- The data protection key ring is now a single point: never rotate it during the cutover window.

## Rollback

`cutover-99-rollback-all.sh` (nginx off, legacy start); the database is never touched; the new binary is rolled back
separately with `rollback.sh <stamp>`.
