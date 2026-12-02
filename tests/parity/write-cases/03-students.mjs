// Wave 2 writes, students: POST/PUT /api/students, PATCH /api/students/{id}/status and POST /api/students/{id}/notes.
// ZZ fixture: S1 and S2 are enrolled in circle A, S3 in circle B; the scoped account sees circle A only.
// Cases run in order on both databases: the scoped and refusal cases come before the withdrawal that ends S3's enrollment.
const S1 = 'd0000000-0000-4000-8000-000000000001';
const S2 = 'd0000000-0000-4000-8000-000000000002';
const S3 = 'd0000000-0000-4000-8000-000000000003';
const MISSING = 'ffffffff-0000-4000-8000-0000000000ff';
const TABLES = ['students', 'circle_enrollments', 'student_notes', 'app_users', 'user_permissions'];
const WRITERS = ['manager', 'scopedManager', 'editor', 'academic', 'finance', 'anonymous'];

const student = (overrides = {}) => ({ fullName: 'ZZ Parity Student', ageYears: 9, phone: '01000000099', guardianName: 'ZZ Guardian', guardianPhone: '01000000098', joinedOn: '2026-02-01', status: 'active', notes: 'ZZ note', gender: 'male', guardianGender: 'female', ...overrides });
const write = (id, method, path, body, roles = WRITERS) => ({ id, method, path, body, roles, writes: true, tables: TABLES });
const change = (value, effectiveOn) => ({ status: value, ...(effectiveOn ? { effectiveOn } : {}) });

export const cases = [
  write('student-create', 'POST', '/api/students', student()),
  write('student-create-generated-code-minimal', 'POST', '/api/students', { fullName: 'ZZ Parity Minimal', joinedOn: '2026-02-01', status: 'paused' }, ['manager', 'editor']),
  write('student-create-bad-name', 'POST', '/api/students', student({ fullName: '   ' }), ['manager', 'editor']),
  write('student-create-long-fields', 'POST', '/api/students', student({ studentCode: 'c'.repeat(41), guardianName: 'g'.repeat(181), notes: 'n'.repeat(10001) }), ['manager']),
  write('student-create-bad-age', 'POST', '/api/students', student({ ageYears: 121 }), ['manager']),
  write('student-create-bad-phone', 'POST', '/api/students', student({ phone: '01x', guardianPhone: 'abc' }), ['manager']),
  write('student-create-bad-status', 'POST', '/api/students', student({ status: 'gone' }), ['manager']),
  write('student-create-bad-gender', 'POST', '/api/students', student({ gender: 'x', guardianGender: 'y' }), ['manager']),
  write('student-create-missing-joined', 'POST', '/api/students', { fullName: 'ZZ Parity No Date', status: 'active' }, ['manager']),
  write('student-create-duplicate-code', 'POST', '/api/students', student({ studentCode: 'ZZ-PAR-S1' }), ['manager']),
  write('student-create-with-account', 'POST', '/api/students', student({ fullName: 'ZZ Parity With Account', accountUsername: ' ZZ_Par_Guardian ', accountPassword: 'ZZ-Par-123456' }), ['owner', 'manager', 'editor']),
  write('student-create-account-short-password', 'POST', '/api/students', student({ accountUsername: 'zz_par_other', accountPassword: '123' }), ['owner']),
  write('student-create-account-duplicate-username', 'POST', '/api/students', student({ accountUsername: 'zz_par_guardian', accountPassword: 'ZZ-Par-123456' }), ['owner']),
  write('student-create-account-password-only', 'POST', '/api/students', student({ accountPassword: 'ZZ-Par-123456' }), ['owner']),

  write('student-update', 'PUT', `/api/students/${S1}`, student({ fullName: 'ZZ-TEST Student One edited', studentCode: 'ZZ-PAR-S1', joinedOn: '2026-01-01', gender: 'female' })),
  write('student-update-blank-code-keeps', 'PUT', `/api/students/${S2}`, student({ fullName: 'ZZ-TEST Student Two edited', joinedOn: '2026-01-01' }), ['manager', 'editor']),
  write('student-update-status-conflict', 'PUT', `/api/students/${S1}`, student({ status: 'paused', joinedOn: '2026-01-01' }), ['manager']),
  write('student-update-duplicate-code', 'PUT', `/api/students/${S1}`, student({ studentCode: 'ZZ-PAR-S2', joinedOn: '2026-01-01' }), ['manager']),
  write('student-update-bad', 'PUT', `/api/students/${S1}`, student({ fullName: '', ageYears: -1 }), ['manager']),
  write('student-update-other-scope', 'PUT', `/api/students/${S3}`, student({ joinedOn: '2026-01-01' }), ['manager', 'scopedManager']),
  write('student-update-missing', 'PUT', `/api/students/${MISSING}`, student(), ['manager', 'scopedManager']),

  write('student-note', 'POST', `/api/students/${S1}/notes`, { noteText: '  ZZ parity note  ' }),
  write('student-note-empty', 'POST', `/api/students/${S1}/notes`, { noteText: '   ' }, ['manager']),
  write('student-note-too-long', 'POST', `/api/students/${S1}/notes`, { noteText: 'n'.repeat(10001) }, ['manager']),
  write('student-note-other-scope', 'POST', `/api/students/${S3}/notes`, { noteText: 'ZZ other scope' }, ['manager', 'scopedManager']),
  write('student-note-missing', 'POST', `/api/students/${MISSING}/notes`, { noteText: 'ZZ missing' }, ['manager', 'scopedManager']),

  write('student-status-pause', 'PATCH', `/api/students/${S1}/status`, change('paused'), ['manager', 'scopedManager', 'editor', 'academic', 'anonymous']),
  write('student-status-resume', 'PATCH', `/api/students/${S1}/status`, change('active', '2026-06-01'), ['manager']),
  write('student-status-invalid', 'PATCH', `/api/students/${S1}/status`, change('gone'), ['manager']),
  write('student-status-future', 'PATCH', `/api/students/${S1}/status`, change('paused', '2099-01-01'), ['manager']),
  write('student-status-before-joined', 'PATCH', `/api/students/${S1}/status`, change('paused', '2025-12-31'), ['manager']),
  write('student-status-archive-with-enrollment', 'PATCH', `/api/students/${S1}/status`, change('archived'), ['manager']),
  write('student-status-other-scope', 'PATCH', `/api/students/${S3}/status`, change('paused'), ['scopedManager']),
  write('student-status-missing', 'PATCH', `/api/students/${MISSING}/status`, change('paused'), ['manager', 'scopedManager']),
  write('student-status-withdraw', 'PATCH', `/api/students/${S3}/status`, change('withdrawn', '2026-03-01'), ['manager']),
  write('student-status-withdraw-again', 'PATCH', `/api/students/${S3}/status`, change('withdrawn', '2026-03-02'), ['manager']),
  write('student-status-archive', 'PATCH', `/api/students/${S3}/status`, change('archived'), ['manager'])
];
