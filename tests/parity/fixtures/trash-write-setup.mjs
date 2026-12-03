// Fixture of the Wave 6 trash and audit cases: records with FIXED ids (so the paths of the cases match on both disposable databases),
// inserted by the first trash case (idempotent). Id prefixes: a7 teachers, b7 circles, c7 slots, d7 students, e7 enrollments,
// f7 charges, 97 payments, 9b student attendance, 9c student notes, 9d teacher notes.
export const CIRCLE_A = 'b0000000-0000-4000-8000-00000000000a';
export const MISSING = 'ffffffff-0000-4000-8000-0000000000ff';
const id = (prefix, n) => `${prefix}000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
export const T_FREE = id('a7', 1); export const T_OWNER = id('a7', 2); export const T_THREE = id('a7', 3);
export const C_TWO = id('b7', 2); export const C_THREE = id('b7', 3); export const C_FOUR = id('b7', 4);
export const SLOT_TWO = id('c7', 2); export const SLOT_THREE = id('c7', 3); export const SLOT_FOUR = id('c7', 4);
export const S_FREE = id('d7', 1); export const S_FULL = id('d7', 2); export const S_SCOPED = id('d7', 4); export const S_AUDIT = id('d7', 5);
export const ENROLL_FULL = id('e7', 2); export const ENROLL_SCOPED = id('e7', 4);
export const CHARGE_FULL = id('f7', 2); export const PAYMENT_FULL = id('97', 2); export const ATTEND_FULL = id('9b', 1);
export const NOTE_STUDENT = id('9c', 1); export const NOTE_TEACHER = id('9d', 1);
const OWNER = "(SELECT id FROM app_users WHERE username='zz_parity_owner')";
const student = (n, label) => ` ('${id('d7', n)}', 'ZZ-W6-S${n}', 'ZZ-TEST ${label}', '0100000040${n}', 'ZZ Guardian', '0100000041${n}', '2026-01-01', 'active', now(), now(), 9, FALSE)`;

export const TRASH_SETUP = `
INSERT INTO teachers (id, teacher_code, full_name, phone, status, notes, hourly_rate, created_at, updated_at, is_trashed) VALUES
 ('${T_FREE}', 'ZZ-W6-TT1', 'ZZ-TEST Free Teacher', '01000000051', 'active', NULL, 40.00, now(), now(), FALSE),
 ('${T_OWNER}', 'ZZ-W6-TT2', 'ZZ-TEST Circle Teacher', '01000000052', 'active', NULL, 40.00, now(), now(), FALSE),
 ('${T_THREE}', 'ZZ-W6-TT3', 'ZZ-TEST Third Teacher', '01000000053', 'active', NULL, 40.00, now(), now(), FALSE)
ON CONFLICT (id) DO NOTHING;
INSERT INTO circles (id, circle_code, name, teacher_id, monthly_fee, schedule_text, is_active, created_at, updated_at, is_trashed, starts_on) VALUES
 ('${C_TWO}', 'ZZ-W6-C2', 'ZZ-TEST W6 Circle Two', '${T_OWNER}', 100.00, 'Wed 09:00', TRUE, now(), now(), FALSE, '2026-01-01'),
 ('${C_THREE}', 'ZZ-W6-C3', 'ZZ-TEST W6 Circle Three', '${T_THREE}', 100.00, 'Mon 14:00', TRUE, now(), now(), FALSE, '2026-01-01')
ON CONFLICT (id) DO NOTHING;
INSERT INTO circle_schedule_slots (id, circle_id, day_of_week, starts_at, duration_minutes, is_active, created_at, is_trashed) VALUES
 ('${SLOT_TWO}', '${C_TWO}', 3, '09:00', 60, TRUE, now(), FALSE),
 ('${SLOT_THREE}', '${C_THREE}', 1, '14:00', 60, TRUE, now(), FALSE)
ON CONFLICT (id) DO NOTHING;
INSERT INTO students (id, student_code, full_name, phone, guardian_name, guardian_phone, joined_on, status, created_at, updated_at, age_years, is_trashed) VALUES
${[student(1, 'Free Student'), student(2, 'Full Student'), student(4, 'Scoped Student'), student(5, 'Audit Student')].join(',\n')}
ON CONFLICT (id) DO NOTHING;
INSERT INTO circle_enrollments (id, student_id, circle_id, starts_on, ends_on, agreed_monthly_fee, status, created_at, is_trashed) VALUES
 ('${ENROLL_FULL}', '${S_FULL}', '${C_TWO}', '2026-01-01', NULL, 100.00, 'active', now(), FALSE),
 ('${ENROLL_SCOPED}', '${S_SCOPED}', '${CIRCLE_A}', '2026-01-01', NULL, 100.00, 'active', now(), FALSE)
ON CONFLICT (id) DO NOTHING;
INSERT INTO monthly_charges (id, enrollment_id, billing_month, amount_due, note, created_at, is_trashed) VALUES
 ('${CHARGE_FULL}', '${ENROLL_FULL}', '2026-03-01', 100.00, 'ZZ-W6 charge', now(), FALSE)
ON CONFLICT (id) DO NOTHING;
INSERT INTO payments (id, monthly_charge_id, amount, paid_at, method, reference, note, recorded_by, created_at, is_trashed) VALUES
 ('${PAYMENT_FULL}', '${CHARGE_FULL}', 40.00, '2026-03-02 09:00+02', 'cash', 'ZZ-W6-P', 'ZZ-W6 payment', ${OWNER}, now(), FALSE)
ON CONFLICT (id) DO NOTHING;
INSERT INTO student_attendance (id, schedule_slot_id, enrollment_id, session_date, status, note, marked_by, marked_at, is_trashed) VALUES
 ('${ATTEND_FULL}', '${SLOT_TWO}', '${ENROLL_FULL}', '2026-03-04', 'present', NULL, ${OWNER}, '2026-03-04 09:40+02', FALSE)
ON CONFLICT (id) DO NOTHING;
INSERT INTO student_notes (id, student_id, note_text, created_by, created_at, is_trashed) VALUES
 ('${NOTE_STUDENT}', '${S_FREE}', 'ZZ-W6 student note', ${OWNER}, '2026-03-05 12:00+02', FALSE)
ON CONFLICT (id) DO NOTHING;
INSERT INTO teacher_notes (id, teacher_id, note_text, created_by, created_at, is_trashed) VALUES
 ('${NOTE_TEACHER}', '${T_FREE}', 'ZZ-W6 teacher note', ${OWNER}, '2026-03-05 12:05+02', FALSE)
ON CONFLICT (id) DO NOTHING;`;

/** A teacher-schedule overlap with slot THREE (Monday 14:00): restoring circle THREE then fails. Removed again by OVERLAP_OFF. */
export const OVERLAP_ON = `
INSERT INTO circles (id, circle_code, name, teacher_id, monthly_fee, schedule_text, is_active, created_at, updated_at, is_trashed, starts_on) VALUES
 ('${C_FOUR}', 'ZZ-W6-C4', 'ZZ-TEST W6 Circle Four', '${T_THREE}', 100.00, 'Mon 14:30', TRUE, now(), now(), FALSE, '2026-01-01') ON CONFLICT (id) DO NOTHING;
INSERT INTO circle_schedule_slots (id, circle_id, day_of_week, starts_at, duration_minutes, is_active, created_at, is_trashed) VALUES
 ('${SLOT_FOUR}', '${C_FOUR}', 1, '14:30', 60, TRUE, now(), FALSE) ON CONFLICT (id) DO NOTHING;`;
export const OVERLAP_OFF = `DELETE FROM circle_schedule_slots WHERE id='${SLOT_FOUR}'; DELETE FROM circles WHERE id='${C_FOUR}';`;

/** Restorable audit rows about students (descriptive columns only), one of them also carrying a money field. */
const snapshot = (n, name, extra = '') => `'{"student_code":"ZZ-W6-S${n}","full_name":"${name}","age_years":9,"phone":"0100000040${n}","guardian_name":"ZZ Guardian","guardian_phone":"0100000041${n}","joined_on":"2026-01-01","status":"active","notes":null${extra}}'::jsonb`;
const auditRow = (entity, n, name, extra) => `INSERT INTO audit_log (actor_user_id, actor_display_name, action_code, entity_type, entity_id, occurred_at, details, before_data, after_data, request_path, http_method, can_restore)
 VALUES (${OWNER}, 'ZZ-W6 actor', 'student.update', 'students', '${entity}', now(), '{}'::jsonb, ${snapshot(n, name, extra)}, '{}'::jsonb, '/api/students/${entity}', 'PUT', TRUE);`;
export const AUDIT_SETUP = [auditRow(S_AUDIT, 5, 'ZZ-TEST Audit Student Before'), auditRow(S_SCOPED, 4, 'ZZ-TEST Scoped Student Before'),
  auditRow(S_FREE, 1, 'ZZ-TEST Money Before', ',"amount":55')].join('\n');

export const TRASH_TABLES = ['trash_items', 'students', 'teachers', 'circles', 'circle_schedule_slots', 'circle_enrollments', 'student_attendance',
  'teacher_attendance', 'student_notes', 'teacher_notes', 'monthly_charges', 'payments', 'advertising_expenses', 'operating_expenses'];
