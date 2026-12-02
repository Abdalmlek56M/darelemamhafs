# Legacy retirement, Waves 0-2 on production (2 Dec 2026)

Commit `addfbd5` (fast-forward of main from `e1f73ea`), deploy stamp `20261202-203532`, no new migration (ledger stays 51).

## What moved
- Wave 1: read routes of health details, permissions, collections, finance entry options, collection reports, four summaries.
- Wave 2: reads and writes of students, teachers, circles, schedule slots (with notes and status change), plus the audit, charge-audit, teacher-notes and reset-candidates reads.
- Trash, restore, DELETE, enrollments, payments, charges, auth, branding and media stay on the legacy host.
- The legacy host keeps every route as a fallback. nginx decides per path and method; the response header `X-Dar-Route` says which host answered.

## Deploy
`deploy/update.sh` (database dump with sha256, quality gate, build, swap of both hosts, smoke, automatic rollback). Then the nginx snippets were rendered with `deploy/nginx/render-wave1.sh` and `render-wave2.sh` (production ports, https), installed under names that do not collide with staging, and nginx was reloaded after `nginx -t`.

## Revert
- nginx only (data untouched): remove the two include lines of the vhost and the map file, `nginx -t`, reload. Script: `w-prod-nginx.sh off`.
- Binaries: `sudo bash /opt/dar/deploy/rollback.sh 20261202-203532`.
- Database dump from before the deploy: `/var/lib/dar/backups/db/dar-pre-deploy-20261202-203532.dump`.

## Verified
Row counts for users, students, teachers, circles, enrollments, payments, attendance and audit rows equal before and after; unauthenticated answers identical before and after the switch; routed paths answer `X-Dar-Route: new`; pages 200; service journals clean.
Not verified: a signed-in write through the new path on production (no test accounts, no test data on production); post-deploy login smoke (no smoke credentials configured).
