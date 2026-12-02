# Memorization tracking, reports and homework (phase 5)

Status: design, ready to implement when a disposable PostgreSQL is available to verify the SQL.
Plan waves 16 (tracking and reports) and 17 (homework and statistics). Depends on the student and
guardian accounts (`student-guardian-accounts.md`) for the parent and student views.

## 1. Scope

- Per student: memorized ranges (surah and ayah), mistake categories (tajweed and others), session
  notes, ratings.
- Teacher quick entry during a session on a phone (under 30 seconds per student).
- Monthly report for the guardian; a reduced part for the student.
- Homework: assign, submit (text or audio), teacher feedback.
- Speaking time and attendance statistics per session and month.

Not here: the shared mushaf (`mushaf-sources-and-plan.md`; its marks feed the same mistake table).

## 2. Reuse

| Existing | Use |
|---|---|
| `teacher_sessions`, `student_attendance`, `circle_enrollments` | a record belongs to a session and an enrollment, so scope and money rules stay untouched |
| `student_notes` (migration 002) | stays the private staff note; the new "session note" is separate so nothing private leaks to parents |
| Teacher live and roster screens (`frontend/src/teacher/`) and the offline mark queue (wave 8) | quick entry rides the same queue so it works with a weak connection |
| `LegacyScope` and the scope loader | a restricted staff account only writes and reads records of its circles |
| `LoadState`, `Empty`, `MoreMenu`, `SubTabs`, `FilterPanel`, `ResponsiveTable` | all screens |
| `lib/passwordRules`, `plainArabic.test.ts` | Arabic copy rules apply to the new screens |
| Tour hooks and `student.ts`/`parent.ts` data | add steps for the report and homework screens |
| Media storage (`Media__RootPath`, backed up) | homework audio |

## 3. Data model (additive migration `0NN_memorization.sql`)

| Table | Columns | Notes |
|---|---|---|
| `memorization_entries` | id, enrollment_id (FK), session_id null (FK teacher_sessions), kind ('new','review','recite'), surah smallint, from_ayah, to_ayah, rating smallint (1-5) null, note text null, entered_by (FK app_users), entered_at, client_id uuid, is_trashed | CHECK surah 1-114, from_ayah >= 1, to_ayah >= from_ayah. Ayah upper bounds validated in code from a small constant table (ayat per surah). UNIQUE (client_id) so a queued retry is idempotent. |
| `mistake_categories` | code (PK), label_ar, group ('tajweed','pronunciation','memory','other'), sort | Seed rows in the migration; owner can add later. |
| `memorization_mistakes` | id, entry_id (FK), category_code (FK), surah, ayah, word_index null, note null, source ('teacher','mushaf_mark') | Many per entry. |
| `session_student_notes` | id, session_id, enrollment_id, visibility ('staff','guardian'), text, entered_by, entered_at | Only `guardian` rows appear in reports (owner decision O9). |
| `monthly_reports` | id, enrollment_id, month date, status ('draft','published'), summary jsonb, published_by, published_at | UNIQUE (enrollment_id, month). `summary` is a snapshot at publication so later edits do not rewrite what the parent saw. |
| `homework_assignments` | id, circle_id, session_id null, title, description, kind ('memorize','review','listen','written'), due_at, created_by, created_at, is_trashed | One per circle or per student (next table). |
| `homework_targets` | assignment_id, enrollment_id, status ('assigned','submitted','reviewed','late') | |
| `homework_submissions` | id, assignment_id, enrollment_id, text null, media_path null, media_type null, byte_size, submitted_by, submitted_at | Limits: audio up to 3 minutes and 5 MB, types audio/webm, audio/mp4, audio/mpeg checked by content, not by name. |
| `homework_feedback` | id, submission_id, rating null, text, by_user, at | |

No change to attendance, money or enrollment tables.

## 4. Endpoints (new host)

Staff (permission plus scope on circle or enrollment):

| Method and path | Permission |
|---|---|
| `POST /api/v1/memorization/entries` (batch, idempotent by `clientId`) | `teaching.memorization.write` (teacher for own sessions; supervisor in scope) |
| `GET /api/v1/memorization/students/{id}?from=&to=` | `teaching.memorization.read` |
| `GET /api/v1/memorization/categories` | any staff |
| `POST /api/v1/reports/monthly/generate?circleId=&month=` | `teaching.reports.write` |
| `POST /api/v1/reports/monthly/{id}/publish` | same; a published report changes only by a new version note |
| `POST/GET /api/v1/homework`, `/homework/{id}/feedback` | `teaching.homework.write` |

Portal (self or approved link, see accounts doc):

| `GET /api/v1/portal/students/{id}/progress` | ranges and ratings, no staff-only notes |
| `GET /api/v1/portal/students/{id}/reports/{month}` | guardian: full report; student: the "part for the student" (ranges, ratings, encouragement text, no internal notes, no money) |
| `GET /api/v1/portal/homework`, `POST /api/v1/portal/homework/{id}/submissions` | student account (or guardian for a young child) |

New codes go into `PermissionCodes.cs` only. Statistics: `GET /api/v1/stats/circles/{id}?month=`
for attendance and speaking time (see 7).

## 5. Teacher quick entry (phone, 360 px)

Flow inside the live class screen, one student at a time:

1. Student list as 48 px rows with a status dot (done today or not). Tap opens a bottom sheet.
2. Sheet: kind chips (جديد، مراجعة، تسميع), surah picker (search by name, last used on top), from and
   to ayah as steppers with a typed fallback, rating as five 44 px stars, mistake chips (the
   categories) that increment a counter, optional one-line note (voice dictation works because it is
   a plain text field).
3. Primary button "حفظ" (sticky, 48 px). Saved entry shows a toast and the row dot turns green. Next
   student is one tap. Defaults: same kind and surah as the last entry, from-ayah = last to-ayah + 1.
4. Offline: the entry goes into the existing queue with a `clientId`; the row shows "في الانتظار"
   until the server confirms; retries cannot duplicate (unique `client_id`).
5. Never blocks attendance marking; it is a separate sheet.

## 6. Monthly report

Content (server-built, snapshot into `summary`): attendance counts for the month, ranges memorized,
number of reviews, average rating, top three mistake categories, teacher note marked for the
guardian, homework completion. Generation is a button for the teacher or supervisor (draft, edit
the note, publish). Guardian screen: month switcher, one scroll, a "share" button using the existing
print or PDF path (PDF with Arabic font is a real-device check). Student part: ranges, ratings and
encouragement only (owner decision O9, default).

## 7. Speaking time and attendance statistics

Source of attendance: existing `livekit_session_attendance` and `student_attendance`. Speaking time
needs a measurement source: the Meet server can store, per seat and session, the total time an
audio track was published and unmuted (from LiveKit webhooks or the room's own mute state). Document
the measure ("time the microphone was open", not "time of speech") and store aggregates in
`session_seat_stats(session_id, user_id, mic_seconds, joined_seconds)`. Display only aggregates; no
audio is needed for this.

## 8. Tests

- DB: range CHECKs, idempotent batch (same `clientId` twice = one row), scope matrix (restricted
  supervisor cannot write outside scope; teacher only for own session), guardian sees only linked
  child and never `staff` notes, published snapshot does not change after later entries.
- Unit: ayah bound validation, default suggestion (next from-ayah), report builder with fixtures.
- Frontend: quick-entry sheet at 360 px (targets 44 px, no horizontal scroll), offline queue
  behaviour (pending and confirmed rows), report screen states (empty, failed, published).
- Source guards: no money calculation in the report builder; no `student_notes` read in portal code.

## 9. Risks

| Risk | Handling |
|---|---|
| Teacher cannot enter data fast enough, so nobody uses it | defaults, one tap per field, measured goal under 30 seconds, test with a real teacher |
| Parents see an internal note | separate visibility table; portal code never reads `student_notes`; test |
| Wrong ayah numbers | validation table, UI steppers bounded per surah |
| Audio storage fills the disk | size and length limits, backup includes the media path, retention decision before launch |
| Children's voices | homework audio visible only to the teacher, student and linked guardian |
| Speaking-time number misread as quality | label it "وقت فتح الميكروفون" |

## 10. Ordered tasks

1. ADR and owner decisions O9 (what the student sees) and the homework limits.
2. Migration (tracking tables and seeded categories); permission codes.
3. Entry endpoints and validation; DB tests.
4. Quick-entry sheet in the teacher live screen; queue integration.
5. Progress and session note screens for staff.
6. Monthly report builder, publish flow, guardian and student screens.
7. Homework tables, endpoints, upload limits; teacher and student screens.
8. Seat statistics from the room; statistics screen.
9. Tour steps and the real-phone check.
