// Wave 4 writes, admin requests: POST /api/admin/requests/{id}/review, PUT /api/admin/requests/{id} (attendance.edit),
// POST .../delete and .../reopen (users.manage). `manager` holds every code but users.manage, `owner` holds all, `scopedManager`
// is limited to circle A. SETUP adds a teacher account for T1 (so the teacher notification is written), a locked March 2026 with
// an attendance row, and the requests R1..R11 below; the dates are fixed and in the past.
const A = 'b0000000-0000-4000-8000-00000000000a';
const B = 'b0000000-0000-4000-8000-00000000000b';
const SLOT_A = 'c0000000-0000-4000-8000-00000000000a';
const SLOT_B = 'c0000000-0000-4000-8000-00000000000b';
const T1 = 'a0000000-0000-4000-8000-000000000001';
const T2 = 'a0000000-0000-4000-8000-000000000002';
const R = (n) => `95000000-0000-4000-8000-0000000000${String(n).padStart(2, '0')}`;
const MARCH_ROW = '94000000-0000-4000-8000-0000000000b1';
const MISSING = 'ffffffff-0000-4000-8000-0000000000ff';
const TABLES = ['attendance_requests', 'teacher_attendance', 'teacher_sessions', 'notifications'];
const EDITORS = ['manager', 'attendanceEditor'];

const request = (n, type, teacher, circle, slot, date, status, extra = {}) =>
  ` ('${R(n)}','${type}','${teacher}','${circle}','${slot}',${extra.attendance ? `'${extra.attendance}'` : 'NULL'},${date ? `'${date}'` : 'NULL'},` +
  `(SELECT id FROM app_users WHERE username='zz_parity_owner'),'ZZ reason ${n}',${extra.payload ? `'${extra.payload}'::jsonb` : 'NULL'},'${status}',now(),now(),FALSE)`;

const SETUP = `
INSERT INTO app_users (id, username, display_name, password_hash, is_active, teacher_id, is_locked) VALUES
 ('96000000-0000-4000-8000-000000000001','zz_att_t1_user','ZZ-TEST Teacher One','not-a-hash',TRUE,'${T1}',FALSE)
ON CONFLICT (id) DO NOTHING;
INSERT INTO payroll_locks (billing_month, is_locked, note) VALUES ('2026-03-01', TRUE, 'ZZ-REQ locked March')
ON CONFLICT (billing_month) DO UPDATE SET is_locked=TRUE;
INSERT INTO teacher_attendance (id, schedule_slot_id, circle_id, teacher_id, session_date, scheduled_start, duration_minutes, status, hourly_rate_snapshot, payable_amount, note, marked_by, marked_at, is_trashed) VALUES
 ('${MARCH_ROW}','${SLOT_A}','${A}','${T1}','2026-03-09','10:00',60,'present',50.00,50.00,'ZZ-REQ',NULL,now(),FALSE)
ON CONFLICT (id) DO NOTHING;
INSERT INTO attendance_requests (id, request_type, teacher_id, circle_id, schedule_slot_id, attendance_id, request_date, requested_by, reason, requested_payload, status, created_at, updated_at, is_trashed) VALUES
${[
  request(1, 'absence', T1, A, SLOT_A, '2026-01-19', 'pending'),
  request(2, 'cancellation', T1, A, SLOT_A, '2026-01-26', 'pending'),
  request(3, 'correction', T1, A, SLOT_A, '2026-01-12', 'pending', { attendance: '94000000-0000-4000-8000-000000000002', payload: '{"durationMinutes":60,"status":"present"}' }),
  request(4, 'absence', T2, B, SLOT_B, '2026-01-20', 'pending'),
  request(5, 'correction', T1, A, SLOT_A, '2026-01-12', 'pending', { payload: '{"durationMinutes":30}' }),
  request(6, 'absence', T1, A, SLOT_A, '2026-03-09', 'approved', { attendance: MARCH_ROW }),
  request(7, 'absence', T1, A, SLOT_A, '2026-01-27', 'pending'),
  request(8, 'absence', T1, A, SLOT_A, '2026-02-03', 'pending'),
  request(9, 'absence', T1, A, SLOT_A, '2026-02-10', 'rejected'),
  request(10, 'absence', T1, A, SLOT_A, '2026-02-17', 'pending'),
  request(11, 'absence', T1, A, SLOT_A, '2026-02-24', 'pending')
].join(',\n')}
ON CONFLICT (id) DO NOTHING;`;

const call = (id, method, path, body, roles, extra = {}) => ({ id, method, path, body, roles, writes: true, tables: TABLES, ...extra });
const review = (id, n, body, roles = EDITORS, extra = {}) => call(id, 'POST', `/api/admin/requests/${n}/review`, body, roles, extra);
const edit = (id, n, body, roles = EDITORS) => call(id, 'PUT', `/api/admin/requests/${n}`, body, roles);
const remove = (id, n, roles = ['owner']) => call(id, 'POST', `/api/admin/requests/${n}/delete`, {}, roles);
const reopen = (id, n, roles = ['owner']) => call(id, 'POST', `/api/admin/requests/${n}/reopen`, {}, roles);

export const cases = [
  review('req-review-approve-absence', R(1), { approve: true, note: '  ZZ ok  ' }, ['manager'], { setupSql: SETUP }),
  review('req-review-again', R(1), { approve: true }),
  review('req-review-reject-with-note', R(2), { approve: false, note: 'ZZ no' }),
  review('req-review-approve-correction', R(3), { approve: true }),
  review('req-review-correction-missing-attendance', R(5), { approve: true }),
  review('req-review-other-circle-scoped', R(4), { approve: true }, ['scopedManager']),
  review('req-review-unknown', MISSING, { approve: true }, ['manager', 'scopedManager']),
  review('req-review-note-too-long', R(11), { approve: false, note: 'x'.repeat(2001) }),
  review('req-review-no-permission', R(7), { approve: true }, ['academic', 'attendance', 'anonymous']),
  review('req-review-reject-no-note', R(11), { approve: false }, ['attendanceEditor']),
  review('req-review-bad-id', 'nope', { approve: true }, ['manager']),

  edit('req-edit-short-reason', R(7), { reason: ' x ' }),
  edit('req-edit', R(7), { reason: '  ZZ new reason  ', date: '2026-01-28', payload: '{"durationMinutes":45}' }),
  edit('req-edit-no-date-no-payload', R(7), { reason: 'ZZ reason again' }),
  edit('req-edit-approved', R(1), { reason: 'ZZ too late' }),
  edit('req-edit-unknown', MISSING, { reason: 'ZZ missing' }, ['manager', 'scopedManager']),
  edit('req-edit-other-circle-scoped', R(4), { reason: 'ZZ other circle' }, ['scopedManager']),
  edit('req-edit-no-permission', R(7), { reason: 'ZZ nope' }, ['academic', 'anonymous']),

  remove('req-delete-needs-users-manage', R(9), ['manager', 'scopedManager', 'academic', 'anonymous']),
  remove('req-delete-rejected', R(9)),
  remove('req-delete-again', R(9)),
  remove('req-delete-pending', R(8)),
  remove('req-delete-approved', R(1)),
  remove('req-delete-unknown', MISSING),

  reopen('req-reopen-needs-users-manage', R(1), ['manager', 'scopedManager', 'academic', 'anonymous']),
  reopen('req-reopen-approved', R(1)),
  reopen('req-reopen-again', R(1)),
  reopen('req-reopen-correction', R(3)),
  reopen('req-reopen-rejected', R(2)),
  reopen('req-reopen-locked-month', R(6)),
  // Not compared: reopening an unknown request. The legacy API answers 500 (an unhandled null); the new host answers 404 with the
  // Arabic message. The new answer is the stricter one and is kept; this is the only known difference of the group.
  review('req-review-after-reopen', R(1), { approve: false, note: 'ZZ changed mind' }),
];
