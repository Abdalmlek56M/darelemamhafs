# Security Baseline — Dar El-Emam Hafs Platform

> Updated: 2026-12-16

## 1. Authentication & Session Security
- **Password Hashing**: PBKDF2-SHA256 (210,000 iterations, fixed-time comparison) in `Dar.Common.Security.PasswordHash`.
- **Sessions**: Server-backed `dar_session` cookie (`DatabaseTicketStore` + `auth_sessions`, `HttpOnly`, `SameSite=Lax`, `Secure` in production) with `session_version` revocation checked on every request (`OnValidatePrincipal`).
- **Logout**: `POST /api/v1/auth/logout` bumps `session_version` and clears both `dar_session` and legacy admin cookies.
- **Google Sign-In**: Server-side ID token verification via `Google.Apis.Auth` against configured `Auth:Google:ClientId` with mandatory `EmailVerified == true`; links `google_subject` once and clears it automatically if an admin changes the account's email.
- **Self-Registration**: `POST /api/v1/auth/register` enforces `accountType ∈ {"student", "guardian"}`, 8–200 char password, Turnstile verification (when enabled), rate limiting (`auth` policy), and assigns zero staff permissions and zero student links until explicitly linked by an admin.
- **Brute-Force & Rate Limiting**: Lockout table (`login_attempts`) checked uniformly before user lookup; `UseAuthentication()` runs before `UseRateLimiter()` so signed-in users get per-user limits while anonymous callers stay IP-scoped.

## 2. Authorization & Scope Isolation
- **Server-Enforced Permissions**: Every endpoint enforces named policies (`PermissionCodes.All`, including `student.portal` and `guardian.portal`). Fixed roles (`SystemRoles`) map cleanly onto these permissions.
- **Unscoped Admin Guard**: Global operations (`/api/admin/users*`, `/api/admin/roles`, `/api/admin/backups*`, `/api/admin/export`, `/api/admin/trash/purge-expired`, `POST /api/v1/students`, `SetUserEmail`, and `AssistantTier == "admin"`) require `ScopeLoader.LoadAsync(...).All == true`.
- **Circle, Hifz & LiveKit Isolation**: `CircleAccessGuard` enforces circle scope across hub/member endpoints; `HifzEndpoints` checks `scope.TeacherIds`; `CollectionReportCreateEndpoint` requires `finance.read`; `LiveKitRoomEndpoints` enforces `audience_gender` and active non-trashed membership on public/member rooms; `AdminUserWriter` clears stale `guardian_students` rows whenever a user's role changes away from `guardian`.
- **Financial & Trash Protection (ADR-0005 / Option أ)**: `TrashMoveHandler` blocks trashing students, circles, or enrollments that have active non-voided payments, and `TrashChildren` never cascades financial rows to trash.
- **Student/Guardian Isolation**: `PortalEndpoints` resolves active non-trashed students strictly via `app_users.student_id` and `guardian_students(user_id, student_id)` (legacy phone fallback requires `>= 7` digits and non-empty student phone).

## 3. Webhooks, Service APIs & Uploads
- **Assistant Service Bridge (`/api/v1/assistant/service/*`)**: HMAC-SHA256 over `ts\nnonce\nmethod\npath\nsha256(body)`, 60s clock skew, single-use nonce replay guard, bounded 64 KB stream read, dedicated rate limit (`assistant-service`), transactional writes with `RequestReviewService` & `audit_log`.
- **LiveKit Recording Webhook**: HS256 JWT verified with `ApiKey`/`ApiSecret`, mandatory `exp`, body SHA-256 check, and bounded 256 KB stream read.
- **Media & CircleHub Uploads**: Avatars, logos, payment receipts, and CircleHub attachments validate declared MIME types & extensions against file **Magic Bytes** (`MediaContentTypes.MatchesDeclared` / `CircleHubHandler`) and enforce size caps and path-separator/traversal confinement (`MediaFileStore`).

## 4. Transport, Headers & CSP
- `SecurityHeadersMiddleware` sets `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `HSTS` on HTTPS, and `Cache-Control: no-store` on all `/api/*` JSON responses (except `/api/media/*`).
- `OpenAPI` schema is mapped in Development only.
- Static SPA CSP (`deploy/nginx/cutover-static.tpl.conf`) restricts scripts/frames/connections to `'self'`, Cloudflare Turnstile, LiveKit WSS, and Google Identity Services (`https://accounts.google.com`).
