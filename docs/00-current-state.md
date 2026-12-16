# Current State — Dar El-Emam Hafs Platform

قاعدة البيانات المحلية تضم 60 migration في المستودع (001→059). يضيف 058 طلب مراجعة البيانات، ويضيف 059 فئة الحلقة (رجال/نساء) وإلزامية النوع ومزامنة البيانات القديمة. هذا وصف للملفات وليس لحالة النشر.

> Updated: 2026-12-15 · Production URL: `https://dar-elemam-hafs.rigxhardware.com`

## 1. Live Architecture (Single-Host Mode)
- **Backend**: `Dar.Api` (.NET 10, modular monolith in `src/`) bound to `127.0.0.1:5081`, served behind Nginx with TLS (Certbot).
- **Frontend**: React 19 + TypeScript + Vite SPA (`frontend/`) published to `/var/lib/dar/web/current`, supporting Light & Dark themes, PWA install, `Ctrl+K` QuickSearch, and role portals (`/`, `/login`, `/portal`, `/teacher`, `/supervisor`, `/management`, `/room/*`).
- **Database**: PostgreSQL 17 (`database/001`..`054_hifz_progress_certificates.sql`), tuned with `conf.d/99-dar-tuning.conf` (`max_connections=200`, `shared_buffers=1GB`, `effective_cache_size=3GB`, `work_mem=16MB`) and composite/trigram indexes (`053_security_perf_indexes.sql`).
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

## 3. Recent Security Hardening (2026-12-14)
- Closed Guardian Portal non-digit phone IDOR (`PortalEndpoints.cs`) and filtered voided/trashed charges & payments from Portal & Assistant arrears.
- Hardened `AssistantServiceWriteEndpoints.cs` with DB transactions, overpayment guards, real `RequestReviewService` (enforcing `PayrollLocks` & attendance effects), and `audit_log` records.
- Moved `UseAuthentication()` before `UseRateLimiter()` in `Program.cs` and restricted OpenAPI to Development.
- Added bounded chunked body reads (`<= 64 KB` / `256 KB`) on HMAC service & LiveKit recording webhooks, required `exp` on LiveKit webhook JWTs, added `UnscopedOnlyEndpointFilter` across all global admin/create endpoints & `AssistantTier`, enforced `Cache-Control: no-store` on `/api/v1/*`, and added magic-byte validation on avatar/logo uploads.
- Removed `.opencode/` (157 unused files) and temporary LiveKit M0 test scripts.

## 4. Verification Commands
- Backend build: `dotnet build src/Host/Dar.Api/Dar.Api.csproj`
- Frontend build & tests: `cd frontend && npm run build && npm test`
- Production deploy: `/opt/dar/deploy/update.sh` (runs migrations, builds backend & frontend, updates SPA, verifies `/health`).
