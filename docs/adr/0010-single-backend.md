# ADR-0010 — Single backend: Dar.Api serves everything, the legacy host is retired

**Status:** Proposed — auth/session deployed to staging; Wave 7b routes implemented on the branch and under verification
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

## Cutover gate

Wave 7b ports backups, export and admin notifications. The branch's route catalog lists zero legacy-only routes.
Step 5 requires that count to stay at zero, full regression and staging verification, and a verified production cutover
followed by a soak period.

## Consequences

- One process, one deploy, one health check, one set of logs. Rollback of the nginx switch is a file restore; the cookie is
  shared, so nobody is signed out by a rollback.
- Configuration `Dar.Api` needs includes `Auth__SetupToken`, the Turnstile keys and `ExpectedHostname`, `Media__RootPath`,
  and `Trash__AutoPurge__Enabled=true` after legacy stops. Backups require the configured PostgreSQL connection and tools
  plus the same persistent `Backup__RootPath` as the legacy host so existing archives stay downloadable.
- The data protection key ring is now a single point: never rotate it during the cutover window.

## Rollback

`cutover-99-rollback-all.sh` (nginx off, legacy start); the database is never touched; the new binary is rolled back
separately with `rollback.sh <stamp>`.
