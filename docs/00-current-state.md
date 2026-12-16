# Current State — Dar El-Emam Hafs Platform

قاعدة البيانات المحلية تضم 61 migration في المستودع (001→060). يضيف 058 طلب مراجعة البيانات، ويضيف 059 فئة الحلقة (رجال/نساء) وإلزامية النوع ومزامنة البيانات القديمة، ويضيف 060 إصلاحات تكامل البيانات بعد المراجعة الشاملة (إعادة بناء فهرس الالتحاق النشط مع `is_trashed = FALSE`، إصلاح دالة إغلاق إشعارات الدفع `dar_resolve_paid_notification`، وتحديث 12 حلقة قديمة بفئة `female`).

> Updated: 2026-12-16 · Production URL: `https://dar-elemam-hafs.rigxhardware.com` · Deployed Commit: `8ed828b` (DarEltahfeez) / `0c5c2a7` (dar-page-assistant)

## 1. Live Architecture (Single-Host Mode)
- **Backend**: `Dar.Api` (.NET 10, modular monolith in `src/`) bound to `127.0.0.1:5081`, served behind Nginx with TLS (Certbot).
- **Frontend**: React 19 + TypeScript + Vite SPA (`frontend/`) published to `/opt/dar/app/api/wwwroot`, supporting Light & Dark themes, PWA install, `Ctrl+K` QuickSearch, live request/recording polling, and role portals (`/`, `/login`, `/portal`, `/teacher`, `/supervisor`, `/management`, `/room/*`).
- **Database**: PostgreSQL 17 (**61 ملف SQL**: `database/001`..`060_audit_integrity_fixes.sql`), tuned with `conf.d/99-dar-tuning.conf` (`max_connections=200`, `shared_buffers=1GB`, `effective_cache_size=3GB`, `work_mem=16MB`) and composite/trigram indexes (`053_security_perf_indexes.sql`).
- **Hifz & Certificates (`054_hifz_progress_certificates.sql`, `Features/Hifz/HifzEndpoints.cs`)**: Scoped Quran Hifz/Muraja'ah/Tajweed progress tracker (`GET /api/v1/hifz/student/{id}`, `POST/DELETE /api/v1/hifz/logs`), verifiable Academy certificates (`POST /api/v1/hifz/certificates`, public `GET /api/v1/hifz/verify/{code}`), printable ornamental certificate view in Student/Guardian, Supervisor, and Admin portals, plus HMAC-signed `/api/v1/assistant/service/hifz-{read,log}`.
- **OpenAPI Contract**: Legacy `backend/DarEltahfeez.Api/` retired; single source of truth `Dar.Api` → `packages/api-client/openapi.v1.json` → `packages/api-client/src/schema.d.ts`.
- **Live Classes & Recording**: Self-hosted LiveKit (`v1.13.11`) + Track-only Egress (`v1.15.0`) + Redis + `dar-recording-worker.timer`, with `Recording__Enabled=true`.
- **AI Assistant Bridge**: Signed server-to-server integration with `dar-page-assistant` (`https://dar-assistant.rigxhardware.com`), cleanly split into focused modules under `src/Host/Dar.Api/Features/Assistant/`:
  - `AssistantServiceAuth.cs` — HMAC-SHA256 verification, 60s skew, nonce replay protection, bounded 64 KB reads.
  - `AssistantServiceEndpoints.cs` & `AssistantServiceOpsReadEndpoints.cs` — 14 read endpoints (`circles`, `circle-students`, `students`, `absences`, `arrears`, `teacher-unmarked`, `teachers`, `schedule`, `pending-requests`, `finance-summary`, `teacher-notes`, `live-sessions`, `unlinked-users`, `hifz-read`).
  - `AssistantServiceWriteEndpoints.cs`, `AssistantServiceOpsWriteEndpoints.cs` & `AssistantServiceAdminWriteEndpoints.cs` — 14 transactional, `audit_log`-recorded write endpoints (`create-student`, `create-circle`, `enroll`, `record-payment`, `review-request`, `mark-attendance`, `add-note`, `assign-teacher`, `transfer-student`, `update-student`, `create-teacher`, `record-expense`, `link-user`, `hifz-log`).
  - `AssistantContext.cs` — strictly scoped per-session context for `supervisor` (today's schedule + pending requests + absences/arrears), `teacher` (own schedule + absences), and `member` (linked students' circles, attendance, and balance).

## 2. Authentication, Registration & Fixed-Role RBAC (Migration `052`)
- **Unified Sign-In & Sign-Up (`/login`)**:
  - Password sign-in (`POST /api/v1/auth/password`) accepts username **or** email and atomically issues `dar_session` (+ management cookie for admin-capable accounts), fixing Turnstile double-burn.
  - Self-registration (`POST /api/v1/auth/register`) creates safe `student` or `guardian` accounts with **zero** staff permissions and **zero** automatic student links.
  - Google Sign-In (`POST /api/v1/auth/google`, public client ID served by `GET /api/v1/auth/config`) supports existing accounts and safe auto-registration for new `student`/`guardian` accounts.
- **Fixed Roles (`SystemRoles` + `GET /api/admin/roles`)**:
  - 5 canonical gender-inclusive roles: `admin` (إدارة الدار), `supervisor` (إشراف), `teacher` (معلم / معلمة), `student` (طالب / طالبة), `guardian` (ولي أمر), with optional collapsible granular overrides in `UserDialog`.
  - Explicit `guardian_students(user_id, student_id)` join table replaces fragile phone-only matching in `PortalEndpoints`.

## 3. Security & Full-Codebase Audit Hardening (2026-12-14 → 2026-12-16)
- **Full 100% Audit (`docs/audits/2026-12-16-full-audit.md`)**: Audited all **1,083/1,083** source & SQL files across `DarEltahfeez` and `dar-page-assistant`; all P1 & P2 findings resolved and deployed (`8ed828b` / `0c5c2a7`).
- **RBAC & Access Control**: Enforced scope checks in `CircleAccessGuard`, `HifzEndpoints` (`scope.TeacherIds`), `CollectionReportCreateEndpoint` (`finance.read`), `SetUserEmail` (`UnscopedOnlyEndpointFilter`), `LiveKitRoomEndpoints` (`audience_gender` + active/non-trashed member check), and automatic `guardian_students` cleanup on role change (`AdminUserWriter`).
- **Financial & Trash Integrity (Option أ — ADR-0005)**: `TrashMoveHandler` blocks trashing any student/circle/enrollment that has active non-voided payments; `TrashChildren` no longer cascades financial rows to trash; trashing a circle closes open LiveKit rooms and pending join requests.
- **Uploads & Webhooks**: Magic-byte validation on avatars, logos, receipts, **and CircleHub attachments** (`CircleHubHandler` + path separator guard); bounded chunked body reads (`<= 64 KB` / `256 KB`) on HMAC service & LiveKit recording webhooks with mandatory `exp`.
- **Frontend & Offline Reliability**: Fixed `canOpenPage` RBAC routes (`notifications`/`requests`/`teacher-notes`), `UsersPage` hooks order, `PaymentsPage` `'not-set'` filter, `DashboardPage` hours formatting, mandatory gender in `RegisterWizard`, gender mismatch warnings in enrollment dialogs, `useTeacherAppState` offline outbox (`status === 0` + preserve `note`), and split `CircleHubPage` / `RegisterWizard` under 400 lines.

## 4. Load Test Baseline & Verification (2026-12-16)
- **VPS Staged Read-Only Load Test (Mixed Personas, 74,841 total requests, 0 DB writes, 0 errors)**:
  - **100 VUs**: 3,516 req/s · `p50=17.7ms` · `p95=75.0ms` · PG conns `4/200` · RAM `4.2/7.9 GB`
  - **300 VUs**: 3,701 req/s · `p50=53.8ms` · `p95=247.3ms` · PG conns `4/200` · RAM `4.2/7.9 GB`
  - **1,000 VUs**: 2,047 req/s · `p50=299.0ms` · `p95=2,065ms` · PG conns `5/200` · RAM `4.3/7.9 GB`
- **Automated Checks**: `dotnet build Dar.slnx` (0 errors, 12/12 projects), Frontend Vitest (**140 files / 596 tests PASS**), Assistant `npm test` (**119/119 PASS**), `node tests/regression/docs-migration-count/run.mjs`.
- **Production Deploy**: `/opt/dar/deploy/update.sh` (backup → migrations → build → swap → smoke).
