// Wave 3 writes, enrollments: POST /api/enrollments, POST /api/circle-enrollments/bulk and PATCH /api/enrollments/{id}/pause|resume|end.
// Fixture ids are inserted by the first case (idempotent, same ids on both databases) so the PATCH paths match on both hosts.
// Circle A is the scoped account's circle; circle B and student S3 are outside it; CC is a closed circle of teacher T1.
const A = 'b0000000-0000-4000-8000-00000000000a';
const B = 'b0000000-0000-4000-8000-00000000000b';
const CC = 'b1000000-0000-4000-8000-0000000000cc';
const Z = (n) => `d1000000-0000-4000-8000-00000000000${n}`;
const E = (n) => `e1000000-0000-4000-8000-00000000000${n}`;
const MISSING = 'ffffffff-0000-4000-8000-0000000000ff';
const EMPTY = '00000000-0000-0000-0000-000000000000';
const TABLES = ['students', 'circles', 'circle_enrollments'];
const WRITERS = ['manager', 'scopedManager', 'editor', 'enroller', 'academic', 'finance', 'anonymous'];

const student = (n, status = 'active', trashed = 'FALSE') =>
  ` ('${Z(n)}','ZZ-ENR-${n}','ZZ-TEST Enroll ${n}','0100000004${n}','ZZ Guardian','0100000005${n}','2026-01-01','${status}',now(),now(),9,${trashed})`;
const enrollmentRow = (n, studentNo, circle, startsOn, endsOn, fee, status, trashed = 'FALSE') =>
  ` ('${E(n)}','${Z(studentNo)}','${circle}','${startsOn}',${endsOn ? `'${endsOn}'` : 'NULL'},${fee},'${status}',now(),${trashed})`;

const SETUP = `
INSERT INTO students (id, student_code, full_name, phone, guardian_name, guardian_phone, joined_on, status, created_at, updated_at, age_years, is_trashed) VALUES
${[student(1), student(2), student(3), student(4), student(5), student(6), student(7, 'active', 'TRUE'), student(8, 'paused'), student(9)].join(',\n')}
ON CONFLICT (id) DO NOTHING;
INSERT INTO circles (id, circle_code, name, teacher_id, monthly_fee, schedule_text, is_active, created_at, updated_at, is_trashed, starts_on) VALUES
 ('${CC}','ZZ-ENR-CC','ZZ-TEST Closed Circle','a0000000-0000-4000-8000-000000000001',120.00,'none',FALSE,now(),now(),FALSE,'2026-01-01')
ON CONFLICT (id) DO NOTHING;
INSERT INTO circle_enrollments (id, student_id, circle_id, starts_on, ends_on, agreed_monthly_fee, status, created_at, is_trashed) VALUES
${[
  enrollmentRow(1, 1, A, '2026-01-01', null, '200.00', 'active'),
  enrollmentRow(2, 2, A, '2026-01-01', null, '200.00', 'active'),
  enrollmentRow(3, 3, B, '2026-01-01', null, '300.00', 'active'),
  enrollmentRow(4, 4, A, '2026-01-01', null, '200.00', 'paused'),
  enrollmentRow(5, 5, A, '2026-01-01', null, '200.00', 'paused'),
  enrollmentRow(6, 5, A, '2026-02-01', null, '200.00', 'active'),
  enrollmentRow(7, 6, A, '2026-01-01', '2026-02-01', '200.00', 'ended'),
  enrollmentRow(8, 9, A, '2026-01-01', null, '200.00', 'active'),
  enrollmentRow(9, 9, B, '2026-03-01', null, '300.00', 'active', 'TRUE')
].join(',\n')}
ON CONFLICT (id) DO NOTHING;`;

const write = (id, method, path, body, roles = WRITERS, extra = {}) => ({ id, method, path, body, roles, writes: true, tables: TABLES, ...extra });
const enroll = (studentId, circleId, extra = {}) => ({ studentId, circleId, startsOn: '2026-02-01', ...extra });
const bulk = (circleId, studentIds, extra = {}) => ({ circleId, startsOn: '2026-02-01', studentIds, ...extra });
const patch = (n, action, body, roles = ['manager'], id = `enrollment-${action}-${n}`) =>
  write(id, 'PATCH', `/api/enrollments/${E(n)}/${action}`, body, roles);
const byId = (action, id) => write(`enrollment-${action}-missing`, 'PATCH', `/api/enrollments/${id}/${action}`, {}, ['manager', 'scopedManager']);
const REASON_LONG = 'r'.repeat(501);
const MANY = Array.from({ length: 205 }, (_, i) => `d2000000-0000-4000-8000-${String(i).padStart(12, '0')}`);

export const cases = [
  // Creating one enrollment.
  write('enroll-create-fee', 'POST', '/api/enrollments', enroll(Z(4), B, { agreedMonthlyFee: 250.125 }), ['manager'], { setupSql: SETUP }),
  write('enroll-create-circle-fee', 'POST', '/api/enrollments', enroll(Z(6), B), ['editor']),
  write('enroll-create-editor-fee-forbidden', 'POST', '/api/enrollments', enroll(Z(6), A, { agreedMonthlyFee: 100 }), ['editor', 'enroller']),
  write('enroll-create-manager-fee-missing', 'POST', '/api/enrollments', enroll(Z(6), A), ['manager']),
  write('enroll-create-negative-fee', 'POST', '/api/enrollments', enroll(Z(6), A, { agreedMonthlyFee: -1 }), ['manager']),
  write('enroll-create-huge-fee', 'POST', '/api/enrollments', enroll(Z(6), A, { agreedMonthlyFee: 99999999999 }), ['manager']),
  write('enroll-create-duplicate', 'POST', '/api/enrollments', enroll(Z(1), A, { agreedMonthlyFee: 200 }), ['manager']),
  write('enroll-create-duplicate-paused', 'POST', '/api/enrollments', enroll(Z(5), A, { agreedMonthlyFee: 200 }), ['manager']),
  write('enroll-create-empty-ids', 'POST', '/api/enrollments', enroll(EMPTY, A, { agreedMonthlyFee: 200 }), ['manager', 'scopedManager']),
  write('enroll-create-no-date', 'POST', '/api/enrollments', { studentId: Z(6), circleId: A, agreedMonthlyFee: 200 }, ['manager']),
  write('enroll-create-bad-date', 'POST', '/api/enrollments', { studentId: Z(6), circleId: A, startsOn: '2026-13-45' }, ['manager']),
  write('enroll-create-trashed-student', 'POST', '/api/enrollments', enroll(Z(7), A, { agreedMonthlyFee: 200 }), ['manager']),
  write('enroll-create-paused-student', 'POST', '/api/enrollments', enroll(Z(8), A, { agreedMonthlyFee: 200 }), ['manager']),
  write('enroll-create-missing-student', 'POST', '/api/enrollments', enroll(MISSING, A, { agreedMonthlyFee: 200 }), ['manager']),
  write('enroll-create-missing-circle', 'POST', '/api/enrollments', enroll(Z(6), MISSING, { agreedMonthlyFee: 200 }), ['manager', 'scopedManager']),
  write('enroll-create-closed-circle', 'POST', '/api/enrollments', enroll(Z(6), CC, { agreedMonthlyFee: 120 }), ['manager']),
  write('enroll-create-closed-circle-allowed', 'POST', '/api/enrollments', enroll(Z(6), CC, { agreedMonthlyFee: 120, allowClosedCircle: true }), ['manager']),
  write('enroll-create-allow-closed-needs-circles-edit', 'POST', '/api/enrollments', enroll(Z(2), CC, { allowClosedCircle: true }), ['enroller']),
  write('enroll-create-scoped-own-circle', 'POST', '/api/enrollments', enroll(Z(6), A, { agreedMonthlyFee: 200 }), ['scopedManager']),
  write('enroll-create-scoped-other-circle', 'POST', '/api/enrollments', enroll(Z(2), B, { agreedMonthlyFee: 300 }), ['scopedManager']),
  write('enroll-create-scoped-other-student', 'POST', '/api/enrollments', enroll(Z(3), A, { agreedMonthlyFee: 200 }), ['scopedManager']),
  write('enroll-create-no-permission', 'POST', '/api/enrollments', enroll(Z(2), B), ['academic', 'finance', 'anonymous']),

  // Bulk enrollment.
  write('bulk-legacy-list', 'POST', '/api/circle-enrollments/bulk', bulk(B, [Z(5), Z(6), Z(1), Z(1), EMPTY, MISSING]), ['manager']),
  write('bulk-explicit-fees', 'POST', '/api/circle-enrollments/bulk', { circleId: A, startsOn: '2026-02-01', students: [{ studentId: Z(8), agreedMonthlyFee: 90 }, { studentId: Z(9), agreedMonthlyFee: 91.239 }, { studentId: Z(9), agreedMonthlyFee: 5 }] }, ['manager']),
  write('bulk-explicit-wins', 'POST', '/api/circle-enrollments/bulk', { circleId: CC, startsOn: '2026-02-01', allowClosedCircle: true, studentIds: [Z(1)], students: [{ studentId: Z(2) }] }, ['manager']),
  write('bulk-fee-needs-finance-edit', 'POST', '/api/circle-enrollments/bulk', { circleId: A, startsOn: '2026-02-01', students: [{ studentId: Z(4), agreedMonthlyFee: 10 }] }, ['editor', 'enroller']),
  write('bulk-bad-fee', 'POST', '/api/circle-enrollments/bulk', { circleId: A, startsOn: '2026-02-01', students: [{ studentId: Z(4), agreedMonthlyFee: -5 }] }, ['manager']),
  write('bulk-circle-fee-no-finance', 'POST', '/api/circle-enrollments/bulk', bulk(A, [Z(4)]), ['editor']),
  write('bulk-empty-list', 'POST', '/api/circle-enrollments/bulk', bulk(A, []), ['manager']),
  write('bulk-no-circle', 'POST', '/api/circle-enrollments/bulk', bulk(EMPTY, [Z(4)]), ['manager', 'scopedManager']),
  write('bulk-no-date', 'POST', '/api/circle-enrollments/bulk', { circleId: A, studentIds: [Z(4)] }, ['manager']),
  write('bulk-missing-circle', 'POST', '/api/circle-enrollments/bulk', bulk(MISSING, [Z(4)]), ['manager', 'scopedManager']),
  write('bulk-closed-circle', 'POST', '/api/circle-enrollments/bulk', bulk(CC, [Z(4)]), ['manager']),
  write('bulk-allow-closed-needs-circles-edit', 'POST', '/api/circle-enrollments/bulk', bulk(CC, [Z(4)], { allowClosedCircle: true }), ['enroller']),
  write('bulk-scoped-own-circle', 'POST', '/api/circle-enrollments/bulk', bulk(A, [Z(4)]), ['scopedManager']),
  write('bulk-scoped-other-circle', 'POST', '/api/circle-enrollments/bulk', bulk(B, [Z(2)]), ['scopedManager']),
  write('bulk-scoped-other-student', 'POST', '/api/circle-enrollments/bulk', bulk(A, [Z(3)]), ['scopedManager']),
  write('bulk-too-many', 'POST', '/api/circle-enrollments/bulk', bulk(B, MANY), ['manager']),
  write('bulk-no-permission', 'POST', '/api/circle-enrollments/bulk', bulk(B, [Z(4)]), ['academic', 'finance', 'anonymous']),

  // Pause, resume, end.
  patch(1, 'pause', { reason: '  ZZ travel  ' }),
  patch(1, 'pause', { reason: 'again' }, ['manager'], 'enrollment-pause-1-again'),
  patch(1, 'resume', { effectiveOn: '2026-01-15' }, ['manager'], 'enrollment-resume-1-before-last-event'),
  patch(1, 'resume', { reason: null }),
  patch(1, 'resume', {}, ['manager'], 'enrollment-resume-1-not-paused'),
  patch(1, 'end', {}),
  patch(1, 'end', {}, ['manager'], 'enrollment-end-1-again'),
  patch(2, 'pause', {}, ['scopedManager', 'editor', 'enroller', 'academic', 'finance', 'anonymous']),
  patch(3, 'pause', {}, ['scopedManager']),
  patch(3, 'end', { endsOn: '2026-02-15' }, ['scopedManager', 'manager']),
  patch(4, 'resume', { reason: 'ZZ back' }, ['editor']),
  patch(5, 'resume', {}),
  patch(7, 'resume', {}),
  patch(7, 'pause', {}),
  patch(8, 'pause', { effectiveOn: '2099-01-01' }, ['manager'], 'enrollment-pause-8-future'),
  patch(8, 'pause', { effectiveOn: '2025-12-31' }, ['manager'], 'enrollment-pause-8-before-start'),
  patch(8, 'pause', { reason: REASON_LONG }, ['manager'], 'enrollment-pause-8-long-reason'),
  patch(8, 'resume', { reason: REASON_LONG }, ['manager'], 'enrollment-resume-8-long-reason'),
  patch(8, 'resume', { effectiveOn: '2099-01-01' }, ['manager'], 'enrollment-resume-8-future'),
  patch(8, 'end', { endsOn: '2099-01-01' }, ['manager'], 'enrollment-end-8-future'),
  patch(8, 'end', { endsOn: '2025-12-31' }, ['manager'], 'enrollment-end-8-before-start'),
  patch(8, 'pause', { effectiveOn: 'not-a-date' }, ['manager'], 'enrollment-pause-8-bad-date'),
  patch(8, 'end', { endsOn: '2026-03-01' }, ['manager'], 'enrollment-end-8-ok'),
  patch(9, 'pause', {}, ['manager'], 'enrollment-pause-9-trashed'),
  byId('pause', MISSING),
  byId('resume', MISSING),
  byId('end', MISSING)
];
