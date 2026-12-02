# Student and guardian accounts (phase 2)

Status: design, ready to implement when a disposable PostgreSQL is available to verify the SQL.
Nothing here is built. Plan waves 13 (server) and 14 (dashboards and children rooms).

## 1. Scope

- Students and guardians sign in with the same unified login as staff and land on a role-aware
  dashboard instead of the "coming soon" page (`MemberPortalComingSoonPage`).
- A student sees only their own circles, upcoming sessions and live rooms. A guardian sees their
  linked children (attendance, payments, notices).
- Children circles (`circles.is_children`, migration 043): only enrolled student accounts or an
  approved link may enter; microphone and camera are locked per room rules **on the server**.
- Out of scope here: memorization data (see `memorization-and-homework.md`), notifications
  (see `audio-recording-and-notifications.md`), self-registration (owner decision O8: the
  administration creates and links accounts).

## 2. What already exists (reuse, do not rebuild)

| Piece | Where | Use |
|---|---|---|
| `app_users.student_id` (unique), `guardian_name`, `guardian_phone` | migration 044 | student account link; guardian text fields stay as display data |
| Gender columns on students, guardians, users, teachers | migration 043 | wording and room rules |
| `circles.is_children` | migration 043 | children rooms |
| Unified login and `resolvePortalPath` | `frontend/src/lib/roleRedirect.ts`, `UnifiedLoginPage` | a user with no staff permission lands on `/portal` |
| One permission catalogue | `src/Common/Dar.Common/Domain/PermissionCodes.cs` | add `student.*` and `guardian.*` codes here only |
| `AccountAuthority` rule (edit only accounts whose permissions you hold) | `Dar.Common` | account creation and linking go through it |
| Scope loader and `LegacyScope` | both hosts | staff scope stays as is; student and guardian scope is a different rule (own data) |
| Room caller resolution, `SeatPermissions`, `RoomPermissions` | Meet module | children restrictions extend this |
| Live list with `canEnter` idea | home live list (`useLiveList`) | student "LIVE" badge and enter or lock icon |
| Tour data `frontend/src/tour/data/student.ts`, `parent.ts` | wave 15 placeholders | fill when the screens exist |

## 3. Model (additive migration `0NN_guardian_links.sql`)

One new table; accounts stay in `app_users`.

| Table | Columns | Notes |
|---|---|---|
| `guardian_links` | id, guardian_user_id (FK app_users), student_id (FK students), relation text, status ('pending','approved','revoked'), approved_by, approved_at, created_by, created_at | UNIQUE (guardian_user_id, student_id). One guardian, many children; one child, many guardians. Only `approved` rows grant access. |
| `room_child_entries` (optional, only if "approved link" entry is kept) | circle_id, student_id, approved_by, expires_at | Entry of a not-yet-enrolled child to a children room. Skip in the first version: enrolled students only. |

Rules: no destructive change; revoking sets `status = 'revoked'` (history stays). A student account
is the existing `app_users.student_id` row. A guardian account is an `app_users` row with
`guardian_name` set and at least one approved link. A user that holds only `student.*` or
`guardian.*` permissions is never a staff user.

## 4. Permissions

New codes (one source, `PermissionCodes.cs`, then the frontend catalogue and the docs count test):

| Code | Holder | Meaning |
|---|---|---|
| `student.portal` | student account | read own circles, sessions, attendance, notices |
| `student.room.enter` | student account | may enter rooms of own circles |
| `guardian.portal` | guardian account | read linked children (approved links only) |
| `guardian.payments.read` | guardian account | see own children's charges and payments (read only) |
| `accounts.members.manage` | administration | create, link, revoke student and guardian accounts (inside the actor's scope; goes through `AccountAuthority`) |

Role templates (user-creation presets) give the first four to the matching account type. They are
**not** added to existing accounts by a migration (owner decision: no migration grants permissions).
An account without a link sees an empty dashboard, never another person's data.

## 5. Endpoints (new host, `/api/v1/portal/...`)

All read endpoints derive "who" from the session, never from a request parameter; a guardian's
child id is checked against `guardian_links` (approved) on every call.

| Method and path | Who | Returns |
|---|---|---|
| `GET /api/v1/portal/me` | student or guardian | type, display name, children list (guardian), flags |
| `GET /api/v1/portal/students/{id}/circles` | student (self) or guardian (linked) | circles, teacher names, weekly slots |
| `GET /api/v1/portal/students/{id}/upcoming?days=` | same | next sessions |
| `GET /api/v1/portal/live` | student or guardian | live rooms of the person's (or child's) circles with `canEnter` and `reason` |
| `GET /api/v1/portal/students/{id}/attendance?month=` | same | statuses only; no internal notes |
| `GET /api/v1/portal/students/{id}/payments?month=` | guardian with `guardian.payments.read` (student: none) | amounts and status computed by the server |
| `POST /api/v1/admin/guardian-links` | `accounts.members.manage` | create link (pending) |
| `POST /api/v1/admin/guardian-links/{id}/approve` and `/revoke` | same | change status; audit row |
| `POST /api/v1/admin/members/{studentId}/account` | same | create student account (no password in the audit trail; reuse the reset flow) |

Responses use plain DTOs with only the fields shown on screen. Money and attendance numbers are
read from existing services, not recomputed in the portal.

## 6. Children rooms: server-side locks

The room token and `SeatPermissions` already restrict screen share and files for children circles.
Extend, on the server:

1. **Entry:** `RoomCallerResolver` admits a children circle only for (a) staff host/members within
   scope, (b) an enrolled student account whose enrollment is active, (c) a guardian with an approved
   link (listen only, see 6.3). No guests and no invite-only entry for children circles.
2. **Mic and camera:** the LiveKit token grants `canPublish` per source. For a student seat in a
   children room, publish sources are empty until the host unmutes or "calls on" that child; the
   existing `livekit_speak_permission` mechanism (migration 047) is the switch. A modified client
   that tries to publish is refused by LiveKit because the token says so, not by the UI.
3. **Guardian seat:** subscribe only (`canPublish = false`, no chat write, no board write).
4. **Revocation:** the five-second host-seat sweep (`LiveKitHostSeatEnforcer`) gets a second rule:
   a seat whose link or enrollment became inactive is removed from the room.
5. The UI shows the same lock icon with a plain reason ("الحلقة للطالبات المسجلات").

## 7. Screens (360 px first)

Student dashboard (replaces coming soon): one primary action per state.

1. Header: name, help button (`data-tour="tour.help"`).
2. Card "الحلقة دلوقتي": if a room is live and `canEnter`, a green LIVE badge and one 48 px
   "ادخلي الحلقة" button; if not allowed, lock icon and the reason.
3. "حصصي الجاية": up to 3 sessions, then "كل المواعيد".
4. "حلقاتي": circle cards with teacher and day/time.
5. Bottom bar (shared `splitBottomBar`): الرئيسية، المواعيد، حضوري، حسابي.

Guardian dashboard: a child switcher (chips, horizontal scroll, 44 px) at the top; per child:
attendance of the month (counts plus last 5 sessions), payments (due, paid, last receipt), notices.
Both pages use `LoadState`, `Empty` with an action, and `ResponsiveTable` cards below the laptop width.

## 8. Tour hooks

Fill `frontend/src/tour/data/student.ts` and `parent.ts` once the pages exist, add
`data-tour="student.live"`, `student.upcoming`, `student.circles`, `parent.child.switcher`,
`parent.attendance`, `parent.payments`, remove `placeholder: true`, mount `TourLauncher`. The
`tourData.test.ts` guard already fails if a target is missing from the sources.

## 9. Tests

- DB matrix (disposable DB): student A cannot read student B; guardian cannot read an unlinked or
  revoked child; pending link reads nothing; account without a link gets empty data; staff routes
  return 403 for portal accounts (extend `scope-route-matrix`).
- Room: children circle entry matrix (enrolled, withdrawn, guest, guardian); token grants contain no
  publish source for a locked student; sweep removes a withdrawn student within the interval.
- Unit: `AccountAuthority` cases for creating and linking; audit rows contain no password.
- Frontend: dashboards render live, locked, empty and failed states; 360 px no horizontal scroll and
  44 px targets; tour data test.
- `docs-current-state` and migration count guards updated.

## 10. Risks

| Risk | Handling |
|---|---|
| Child data seen by the wrong adult | links approved by the administration only; every read checks the link; matrix test |
| Locks only in the UI | tokens carry the grants; test with a hand-made client |
| Account created for the wrong person | create from the student record, show the linked name before saving |
| Several children, several guardians | many-to-many table from day one |
| Phone sharing between siblings | per-account sessions; logout ends that account (existing behaviour) |
| Rate limit of 5 per minute per address with a class behind one address | owner decision on the auth limit before launch |

## 11. Ordered tasks

1. ADR of the model (owner decisions O8, O9) and permission codes in `PermissionCodes.cs`.
2. Migration `guardian_links`; repository with the link check as one reusable query.
3. Admin endpoints (create, approve, revoke, create student account) with `AccountAuthority` and audit.
4. Portal read endpoints and DTOs; matrix tests.
5. Student dashboard, then guardian dashboard; replace `MemberPortalComingSoonPage`.
6. Children-room entry rule, token grants and sweep rule; tests.
7. Fill student and guardian tours; real-phone check of the room locks.
