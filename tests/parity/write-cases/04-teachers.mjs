// Wave 2 writes, teachers: POST/PUT /api/teachers and POST /api/teachers/{id}/notes.
// ZZ fixture: T1 teaches circle A (visible to the scoped account), T2 teaches circle B. `owner` holds users.manage and
// every permission, so only it may create a teacher together with a sign-in account.
const T1 = 'a0000000-0000-4000-8000-000000000001';
const T2 = 'a0000000-0000-4000-8000-000000000002';
const MISSING = 'ffffffff-0000-4000-8000-0000000000ff';
const TABLES = ['teachers', 'teacher_notes', 'app_users', 'user_permissions'];
const WRITERS = ['manager', 'scopedManager', 'editor', 'academic', 'finance', 'anonymous'];

const teacher = (overrides = {}) => ({ fullName: 'ZZ Parity Teacher', phone: '01000000077', hourlyRate: 55, status: 'active', notes: 'ZZ note', gender: 'female', ...overrides });
const write = (id, method, path, body, roles = WRITERS) => ({ id, method, path, body, roles, writes: true, tables: TABLES });

export const cases = [
  write('teacher-create', 'POST', '/api/teachers', teacher()),
  write('teacher-create-without-money-rights', 'POST', '/api/teachers', teacher({ fullName: 'ZZ Parity No Money', hourlyRate: null }), ['manager', 'editor']),
  write('teacher-create-rate-without-rights', 'POST', '/api/teachers', teacher({ fullName: 'ZZ Parity Sneaky Rate' }), ['editor']),
  write('teacher-create-bad-name', 'POST', '/api/teachers', teacher({ fullName: ' ' }), ['manager', 'editor']),
  write('teacher-create-negative-rate', 'POST', '/api/teachers', teacher({ hourlyRate: -1 }), ['manager']),
  write('teacher-create-rate-precision', 'POST', '/api/teachers', teacher({ hourlyRate: 10.005 }), ['manager']),
  write('teacher-create-rate-too-large', 'POST', '/api/teachers', teacher({ hourlyRate: 1e13 }), ['manager']),
  write('teacher-create-bad-status', 'POST', '/api/teachers', teacher({ status: 'paused' }), ['manager']),
  write('teacher-create-bad-phone', 'POST', '/api/teachers', teacher({ phone: 'call me' }), ['manager']),
  write('teacher-create-bad-gender', 'POST', '/api/teachers', teacher({ gender: 'x' }), ['manager']),
  write('teacher-create-long-code', 'POST', '/api/teachers', teacher({ teacherCode: 'c'.repeat(41) }), ['manager']),
  write('teacher-create-duplicate-code', 'POST', '/api/teachers', teacher({ teacherCode: 'ZZ-PAR-T1' }), ['manager']),
  write('teacher-create-with-account', 'POST', '/api/teachers', teacher({ fullName: 'ZZ Parity With Account', username: ' ZZ_Par_Teacher ', password: 'ZZ-Par-123456' }), ['owner', 'manager', 'editor']),
  write('teacher-create-account-short-password', 'POST', '/api/teachers', teacher({ username: 'zz_par_t2', password: '123' }), ['owner']),
  write('teacher-create-account-duplicate-username', 'POST', '/api/teachers', teacher({ username: 'zz_par_teacher', password: 'ZZ-Par-123456' }), ['owner']),
  write('teacher-create-account-username-only', 'POST', '/api/teachers', teacher({ username: 'zz_par_t3' }), ['owner']),

  write('teacher-update', 'PUT', `/api/teachers/${T1}`, teacher({ fullName: 'ZZ-TEST Teacher One edited', teacherCode: 'ZZ-PAR-T1', hourlyRate: 52.5 })),
  write('teacher-update-without-money-rights', 'PUT', `/api/teachers/${T1}`, teacher({ fullName: 'ZZ-TEST Teacher One again', hourlyRate: null, status: 'inactive' }), ['editor']),
  write('teacher-update-rate-without-rights', 'PUT', `/api/teachers/${T1}`, teacher(), ['editor']),
  write('teacher-update-rate-missing', 'PUT', `/api/teachers/${T1}`, teacher({ hourlyRate: null }), ['manager']),
  write('teacher-update-rate-precision', 'PUT', `/api/teachers/${T1}`, teacher({ hourlyRate: 1.234 }), ['manager']),
  write('teacher-update-duplicate-code', 'PUT', `/api/teachers/${T1}`, teacher({ teacherCode: 'ZZ-PAR-T2' }), ['manager']),
  write('teacher-update-bad', 'PUT', `/api/teachers/${T1}`, teacher({ fullName: '', status: 'gone' }), ['manager']),
  write('teacher-update-other-scope', 'PUT', `/api/teachers/${T2}`, teacher(), ['manager', 'scopedManager']),
  write('teacher-update-missing', 'PUT', `/api/teachers/${MISSING}`, teacher(), ['manager', 'scopedManager']),

  write('teacher-note', 'POST', `/api/teachers/${T1}/notes`, { noteText: '  ZZ teacher note  ' }),
  write('teacher-note-empty', 'POST', `/api/teachers/${T1}/notes`, { noteText: '' }, ['manager']),
  write('teacher-note-too-long', 'POST', `/api/teachers/${T1}/notes`, { noteText: 'n'.repeat(10001) }, ['manager']),
  write('teacher-note-other-scope', 'POST', `/api/teachers/${T2}/notes`, { noteText: 'ZZ other scope' }, ['manager', 'scopedManager']),
  write('teacher-note-missing', 'POST', `/api/teachers/${MISSING}/notes`, { noteText: 'ZZ missing' }, ['manager', 'scopedManager'])
];
