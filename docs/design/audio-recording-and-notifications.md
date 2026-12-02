# Audio recording and notifications (phases 7 and 8)

Status: design, ready to implement when a database and a staging server are available. Plan waves
20 (recording) and 21 (notifications and extras). Nothing here is built. Anything that could
interrupt a real class (recording, stopping a service people use, payment changes) needs the owner
first.

## Part A. Audio-only recording (phase 7)

### A1. Scope

Record the audio of selected sessions on the Dar server, with a consent notice and a retention
period; retire the old Google Meet bot safely (stop, never delete); plan self-hosting LiveKit later
(do not move it now).

### A2. Measure CPU first (task 20.1, before any design is frozen)

1. On staging only, with a ZZ-TEST room, run the candidate recorder for 10 and 30 minutes with 2, 6
   and 12 simulated audio publishers.
2. Record per run: CPU of the recorder process (`pidstat` or `top -b` samples every 5 s, mean and
   95th percentile), RAM, disk write rate, file size per hour, and CPU of the LiveKit egress or the
   mixing process if used.
3. Record the host's cores and the load already present during a real class (read-only
   `uptime`, `top` snapshots, never kill anything).
4. Decision rule: recorder 95th percentile under 25% of one core per room and total host load under
   70% with the expected simultaneous rooms (owner decision O14 gives the expected number); otherwise
   record track-by-track (cheaper, mix later) or limit recording to some circles.
5. Write the numbers in `docs/checkpoints/`.

### A3. Options

| Option | Notes |
|---|---|
| LiveKit Egress, audio-only room composite | official path; needs the egress service and its dependencies on the host; one mixed file |
| Track egress per participant | lower CPU while recording (no mixing), several files, mix offline or never; best for homework-like review |
| Own subscriber bot using the server SDK | most control, most code; not recommended first |

Recommendation: measure Egress audio-only (OGG/Opus, low bitrate). Fall back to track egress if the
numbers fail the rule. Whichever is chosen sits behind one `IRoomRecorder` interface in the Meet
module so the engine can change without touching endpoints.

### A4. Consent notice

- Recording is off by default per circle (`livekit_circle_settings.recording_mode`:
  `off`, `ask`, `always`), changed only by an administrator.
- When a room is recorded: a visible banner in the room for every seat ("هذه الحلقة بتتسجل صوتيًا")
  from the moment the recording starts, a sound-free text notice before joining (pre-join screen),
  and a stored acknowledgement row per seat (`recording_consents`: session, user or guest name,
  time, text version).
- Children circles: the guardian's approval is stored once per child (`guardian_links` plus a
  `recording_consent` flag on the link); without it the child's track is not recorded. Exact
  wording and the legal basis are an owner decision (O11); the repository holds a draft only.
- A person who does not accept may stay as a listener with microphone off (nothing of theirs is
  recorded).

### A5. Storage and retention

- Files under the persistent media root (`Media__RootPath`, backed up), subfolder `recordings/`,
  never in the web root; served only through an authenticated endpoint that checks the circle
  scope. The media path must be configured on the server before any recording (see the final
  report checklist).
- Table `session_recordings(id, session_id, circle_id, path, bytes, duration_s, started_at,
  stopped_at, created_by, expires_at, deleted_at, checksum)`.
- Retention default 30 days after the session, set per circle, shown in the administration screen.
  A daily job marks files past `expires_at`; deletion of a recording file is a data deletion, so the
  first release only **lists** expired files and the administrator confirms the removal (owner
  decision before auto-delete).
- Disk guard: refuse to start when free space is under a configured floor (for example 10 GB) and
  warn at 20%.
- Backups include the folder (existing `BACKUP_MEDIA_DIRS` setting); estimate size from the CPU
  test (MB per hour times planned hours).

### A6. Stopping the old Google Meet bot safely

The bot (`dar-meet-bot`, docs 18 to 20) must not be deleted.

1. Inventory first (read-only): is it recording a real class today, which circles use Meet links,
   when is the next scheduled run.
2. Add a setting `meet.bot.enabled` (default true). Stopping means: the schedulers that create bot
   jobs check the setting and create nothing; running jobs finish; the systemd service stays
   installed. The control is a toggle in the administration screen, with an audit row.
3. Only after the owner confirms that no circle depends on Meet recording and the in-house room
   recording works for a trial period, run `systemctl stop dar-meet-bot` outside class hours
   (exact unit name, no pattern kill). Rollback is `systemctl start` and the setting back on.
4. Keep the bot code and its tables; document the stop in the operations runbook.

### A7. Endpoints and screens

| Method and path | Who |
|---|---|
| `PUT /api/v1/circles/{id}/recording` (mode, retention days) | administration |
| `POST /api/v1/rooms/{invite}/recording/start` and `/stop` | host, only if the circle mode allows |
| `POST /api/v1/rooms/{invite}/recording/consent` | any seat; stores acknowledgement |
| `GET /api/v1/recordings?circleId=` and `GET /api/v1/recordings/{id}/audio` | staff in scope; teacher of that circle; never guests |

Screens (360 px): in the room, a clear red recording dot plus banner; host sheet "ابدأ التسجيل"
with the consent text count; administration list of recordings with size, date, expiry and a
download button; circle settings with the three modes in plain Arabic.

### A8. Tests

Recorder interface with a fake (no LiveKit needed); consent stored once per seat and per version;
scope matrix for list and download; disk-floor refusal; retention job lists but does not delete;
bot toggle prevents job creation (source guard plus DB test); frontend banner visible at 360 px.

### A9. Risks

CPU spike degrading live classes (measure, limit simultaneous recordings); disk fill; privacy of
recordings of minors (consent, scope, short retention); losing recordings if the media path is not
persistent (guard at start-up already warns); legal wording (owner).

### A10. Ordered tasks

1. CPU and disk measurement on staging (A2). 2. ADR and owner decisions O11, O14. 3. Migration
(settings, consent, recordings). 4. `IRoomRecorder` and the chosen engine behind a switch that is
off. 5. Consent UI and banner. 6. Storage, listing, authenticated download, retention list.
7. Bot toggle. 8. Trial on one ZZ-TEST room, then one real circle with the owner's consent.
9. Plan for self-hosted LiveKit (separate ADR, no move now).

## Part B. Notifications and extras (phase 8)

### B1. Scope and order

In-app first (no paid services, no new accounts). WhatsApp or SMS later only by owner decision.
Order: parent notifications, missed and inactive lists, make-up sessions, payment methods with
proof, certificates, teacher contract status. Google login only if the owner supplies credentials
(skip otherwise, task 21.4).

### B2. Reuse

The `notifications` and `notification_reads` tables (migration 017) with `scope_circle_id`
(migration 050), the notification endpoints and category filter, the supervisor drawer and teacher
page, `communication_log` (`recipient_type` already allows `student_guardian`), the live
attendance data, the payment and receipt storage, and `useAdminBadge`.

### B3. Parent notifications

- Add `recipient_user_id` (nullable, additive) to notifications so a guardian account can be the
  target; guardian reads only rows addressed to them or to their linked children.
- Events: absence of a child, session cancelled or moved, report published, homework assigned or
  reviewed, payment due (text only; amounts come from the server), payment received.
- A badge in the guardian dashboard bottom bar; mark-as-read as today; quiet hours are not needed
  in-app. Each event type has a switch in `notification_settings` (administration).

### B4. Missed and inactive lists, make-up sessions

- Lists are read-only reports in scope: students absent N sessions in a row, circles with no session
  for X days. Thresholds are settings (owner decision, defaults 3 and 14).
- Make-up session: table `makeup_sessions(id, absence_attendance_id, circle_id, teacher_id,
  scheduled_at, status, created_by)`; requested from the absence row, approved by a supervisor,
  appears in the student's upcoming list. It never changes the original attendance or any pay rule
  (money changes need an owner decision).

### B5. Payment methods and proof upload

- `payment_methods(id, code, label_ar, instructions_ar, active, sort)` configured by the owner
  (bank transfer, wallet, cash at the Dar). Display only; no payment is taken by the app.
- Guardian uploads a proof (image or PDF up to 5 MB, content-type checked) against a charge:
  `payment_proofs(id, charge_id, guardian_user_id, media_path, status 'sent','accepted','rejected',
  reviewed_by, reviewed_at)`. Accepting a proof does not create a payment; the administration
  records the payment through the existing flow so the money rules stay in one place (ADR-0002,
  ADR-0005).
- Needs the persistent media path (same guard as recordings).

### B6. Certificates and teacher contracts

- Certificate: template text with name, achievement, date, teacher; rendered to a print page and
  PDF through the existing print path; a `certificates` table records issued numbers. Wording and
  who signs are owner decisions (O12). Arabic font in PDF is a real-device check.
- Teacher contract status: `teacher_contracts(teacher_id, status, starts_on, ends_on, file_path
  null)` with a reminder when near expiry; visible to the administration only. No salary logic.

### B7. Endpoints (summary)

`GET /api/v1/portal/notifications`, `POST .../read`; `GET /api/v1/reports/inactive`; `POST
/api/v1/makeups`, `POST /api/v1/makeups/{id}/approve`; `GET /api/v1/payment-methods`; `POST
/api/v1/portal/charges/{id}/proofs`, `POST /api/v1/payments/proofs/{id}/review`; `POST
/api/v1/certificates`, `GET /api/v1/certificates/{id}/print`; `GET/PUT /api/v1/teachers/{id}/contract`.
Permissions are new codes in `PermissionCodes.cs`, scope as everywhere else.

### B8. Screens (360 px)

Guardian: notifications list with unread dot, payment methods card with a "ارفع الإيصال" 48 px
button (camera or gallery), proof status chips. Administration: proofs queue as cards with accept
and reject (confirm dialogs, reasons), inactive list as `ResponsiveTable` cards, make-up requests
inside the supervisor requests tab, certificate dialog with preview.

### B9. Tests

Guardian cannot read another family's notifications or proofs; scope on lists; upload content-type
and size limits; accepting a proof changes no money row (source guard); make-up never edits
attendance; certificate numbers unique; frontend states at 360 px.

### B10. Risks

Notification noise (per-event switches, grouping); privacy of payment proofs (scope, no public
URLs); proof images filling the disk (limits, backup size); money confusion (proof is not a
payment); wording for parents (owner reads the Arabic texts).

### B11. Ordered tasks

1. Guardian accounts first (`student-guardian-accounts.md`). 2. Notification recipient column and
guardian endpoints. 3. Guardian notification screen and badge. 4. Event producers (absence, report,
homework). 5. Inactive lists and thresholds. 6. Make-up sessions. 7. Payment methods and proofs
(after the media path is persistent). 8. Certificates. 9. Teacher contract status. 10. Google login
only if credentials are supplied.
