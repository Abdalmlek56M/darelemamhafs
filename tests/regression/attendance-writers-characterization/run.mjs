// Task 5.1: characterization of the writers of teacher attendance and pay. Reads the code only
// (no server, no database). It pins what each writer does TODAY, including the known gaps that
// tasks 5.2 to 5.4 will close; when one of those tasks lands, flip the matching "GAP" check.
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(`../../../${path}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const checks = [];
const check = (name, fn) => checks.push([name, fn]);

const applier = read('src/Common/Dar.Common/Requests/RequestEffectApplier.cs');
const review = read('src/Common/Dar.Common/Requests/RequestReviewService.cs');
const adjust = read('src/Modules/Teaching/Dar.Modules.Teaching/Features/Supervisor/AdjustEndpoint.cs');
const session = read('src/Modules/Teaching/Dar.Modules.Teaching/Features/Teacher/SessionEndpoints.cs');
const legacy = read('backend/DarEltahfeez.Api/DomainEndpoints.ScheduleAttendance.cs');
const restore = read('backend/DarEltahfeez.Api/SystemAdminEndpoints.Requests.cs');

const between = (text, from, to) => {
  const start = text.indexOf(from);
  assert.ok(start >= 0, `${from} not found`);
  const end = to ? text.indexOf(to, start + from.length) : text.length;
  return text.slice(start, end < 0 ? text.length : end);
};

// Writer 1: an approved absence/cancel request (shared service, both hosts).
check('W1 absence/cancel request: pays zero, manual basis, refuses a completed session', () => {
  const body = between(applier, 'ApplyAttendanceStatusAsync', 'ApplyCorrectionAsync');
  assert.match(body, /HasCompletedSessionAsync[\s\S]*throw new InvalidOperationException\(CompletedSessionMessage\)/);
  assert.match(body, /type == "absence" \? "absent" : "cancelled"/);
  assert.match(body, /@status,t\.hourly_rate,0,@note,@reviewer,0,'manual',0,0,FALSE/);
  assert.match(body, /ON CONFLICT \(schedule_slot_id, session_date\) WHERE is_trashed = FALSE DO UPDATE/);
  assert.match(body, /payable_amount=0/);
  assert.match(body, /status IN \('in_progress','awaiting_attendance'\)/);
});

// Writer 2: an approved correction request (same service).
check('W2 correction request: rewrites status, duration and amount by id, pay basis manual', () => {
  const body = between(applier, 'ApplyCorrectionAsync', 'update.ExecuteNonQueryAsync');
  assert.match(body, /UPDATE teacher_attendance SET status=@status,duration_minutes=@duration/);
  assert.match(body, /pay_basis='manual'/);
  assert.match(body, /overtime_minutes=0,undertime_minutes=0/);
  // GAP DATA-05 (task 5.4): nothing stops a positive amount on an absent or cancelled status.
  assert.doesNotMatch(body, /absent|cancelled/);
});

check('W1/W2 review: the payroll month is checked before the effect, in the same transaction', () => {
  assert.match(review, /IsLockedAsync\(connection, transaction, requestDate\.Value, ct\)[\s\S]*ApplyAttendanceStatusAsync/);
  assert.match(review, /IsLockedAsync\(connection, transaction, date, ct\)[\s\S]*ApplyCorrectionAsync/);
  assert.match(review, /FROM teacher_attendance WHERE id=@id AND is_trashed=FALSE FOR UPDATE/);
});

// Writer 3: the supervisor's manual adjustment (new host).
check('W3 supervisor adjustment: locks the row, checks the month and scope, audits in the transaction', () => {
  assert.match(adjust, /WHERE id=@id AND is_trashed=FALSE\s+FOR UPDATE/);
  assert.match(adjust, /PayrollLock\.CheckAsync\(connection, transaction, sessionDate, ct\)/);
  assert.match(adjust, /AllowsCircle\(circleId\) \|\| !scope\.AllowsTeacher\(teacherId\)/);
  assert.match(adjust, /finance\.read/);
  assert.match(adjust, /TeachingAudit\.WriteAsync\(connection, transaction/);
  assert.match(adjust, /UPDATE teacher_sessions\s+SET payable_duration_minutes=@duration, pay_basis='manual'/);
  // GAP DATA-05 (task 5.4): the status is never read, so an absent or cancelled row can get a positive amount.
  assert.doesNotMatch(between(adjust, 'SELECT hourly_rate_snapshot', 'FOR UPDATE'), /\bstatus\b/);
});

// Writer 4: the teacher ends a session (new host).
check('W4 end of session: month check, server-side pay, present row tied to the session', () => {
  assert.match(session, /PayrollLock\.CheckAsync\(connection, transaction, sessionDate, ct\)/);
  assert.match(session, /Money\.TryCalculateTeacherSessionPay\(hourlyRate, scheduled, actual, out var pay\)/);
  assert.match(session, /@payable, 'present', @rate, @amount/);
  assert.match(session, /WHERE teacher_attendance\.teacher_session_id = EXCLUDED\.teacher_session_id/);
  assert.match(session, /if \(status is "completed" or "cancelled"\)/);
});

// Writer 5: the legacy host (duration edit, mark by slot).
check('W5 legacy duration edit: present only, 15 to 360 minutes, audit in the transaction', () => {
  const body = between(legacy, '/api/teacher-attendance/{id:guid}/duration', '/api/student-attendance/roster');
  assert.match(body, /DurationMinutes is < 15 or > 360/);
  assert.match(body, /savedStatus != "present"/);
  assert.match(body, /AuditLogWriter\.WriteAsync\(conn, tx/);
  assert.match(body, /MoneyRules\.TryCalculateTeacherPayableAmount\(hourlyRateSnapshot, request\.DurationMinutes/);
  // GAP DATA-07 (task 5.4): the session and its pay basis are not updated. The month check (RACE-01, task 5.2)
  // now runs on the transaction's own connection, after the row is locked.
  assert.doesNotMatch(body, /teacher_sessions/);
  assert.match(body, /PayrollLocks\.IsLockedAsync\(conn, tx, sessionDate, ct\)/);
  assert.doesNotMatch(body, /PayrollLockService/);
});

check('W5b new host duration edit: same rules, month check inside the transaction after the row lock', () => {
  const body = read('src/Modules/Attendance/Dar.Modules.Attendance/Features/TeacherAttendance/TeacherDurationHandler.cs');
  assert.match(body, /DurationMinutes is < 15 or > 360/);
  assert.match(body, /row\.Status != "present"/);
  assert.match(body, /LockAsync\(conn, tx, id, ct\)[\s\S]*PayrollLocks\.IsLockedAsync\(conn, tx, row\.SessionDate, ct\)[\s\S]*TryCalculateTeacherPayableAmount/);
  assert.match(body, /AuditLogWriter\.WriteAsync\(conn, tx/);
  assert.doesNotMatch(body, /teacher_sessions/);
});

check('W5 legacy mark by slot: month check, substitute note, pay from the snapshot rate', () => {
  const body = between(legacy, 'تاريخ الحصة لا يطابق يوم الموعد');
  assert.match(body, /PayrollLocks\.IsLockedAsync\(conn, tx, request\.SessionDate, ct\)/);
  assert.doesNotMatch(body, /PayrollLockService/);
  assert.match(body, /بديلة عن/);
  assert.match(body, /ON CONFLICT \(schedule_slot_id, session_date\) WHERE is_trashed = FALSE DO UPDATE/);
  assert.match(body, /payable_amount=CASE WHEN EXCLUDED\.status='present' THEN @conflictPayable ELSE 0 END/);
  assert.match(body, /request\.SessionDate > DateOnly\.FromDateTime\(DateTime\.Today\)/);
});

check('W5c new host mark by slot: month check on the transaction connection, same note and pay rules', () => {
  const handler = read('src/Modules/Attendance/Dar.Modules.Attendance/Features/TeacherAttendance/TeacherAttendanceMarkHandler.cs');
  const rules = read('src/Modules/Attendance/Dar.Modules.Attendance/Domain/TeacherAttendanceRules.cs');
  const repo = read('src/Modules/Attendance/Dar.Modules.Attendance/Persistence/TeacherAttendanceWriteRepository.cs');
  assert.match(handler, /PayrollLocks\.IsLockedAsync\(conn, tx, request\.SessionDate, ct\)/);
  assert.match(handler, /request\.SessionDate > DateOnly\.FromDateTime\(DateTime\.Today\)/);
  assert.match(rules, /بديلة عن/);
  assert.match(repo, /ON CONFLICT \(schedule_slot_id, session_date\) WHERE is_trashed = FALSE DO UPDATE/);
  assert.match(repo, /payable_amount=CASE WHEN EXCLUDED\.status='present' THEN @conflictPayable ELSE 0 END/);
});

// Writer 6: restore of a request effect (legacy trash and history).
check('W6 restore of a request effect: puts back the old row, no month check, no change check', () => {
  const body = between(restore, 'RestoreEffectAsync');
  assert.match(body, /FROM jsonb_populate_record\(NULL::teacher_attendance, @json::jsonb\) b/);
  assert.match(body, /UPDATE teacher_attendance SET is_trashed=TRUE WHERE id=@id/);
  // GAP DATA-03 (task 5.3): nothing compares the current row with the saved "after" image.
  assert.doesNotMatch(body, /effect_after|IsLocked|PayrollLock/);
});

// Everything above shares one money rule.
check('the money rule is one function used by every writer', () => {
  assert.match(read('backend/DarEltahfeez.Api/MoneyRules.cs'), /Money\.TryCalculateTeacherPayableAmount\(hourlyRateSnapshot, durationMinutes, out payableAmount\)/);
  assert.match(review, /Money\.TryCalculateTeacherPayableAmount\(rate, duration, out var computed\)/);
  assert.match(adjust, /Money\.TryCalculateTeacherPayableAmount\(rate, request\.PayableDurationMinutes/);
});

let failed = 0;
for (const [name, fn] of checks) {
  try { fn(); console.log(`PASS ${name}`); } catch (error) { failed++; console.log(`FAIL ${name}\n  ${error.message.split('\n')[0]}`); }
}
console.log(`${checks.length - failed}/${checks.length} checks passed`);
process.exit(failed ? 1 : 0);
