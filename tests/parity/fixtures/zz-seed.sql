\set ON_ERROR_STOP on
-- ZZ parity fixture: a small school with real money in January 2026, so the finance routes answer
-- non-zero numbers. Applied to a disposable dar_reg_parity_* database only (run-parity.mjs seed).
-- Fixed ids make every run identical; ON CONFLICT keeps it safe to apply twice.
-- Circle A is the only circle the 'scoped' role may see; circle B and student 3 are outside it.
BEGIN;
INSERT INTO teachers (id, teacher_code, full_name, phone, status, notes, hourly_rate, created_at, updated_at, is_trashed) VALUES
 ('a0000000-0000-4000-8000-000000000001', 'ZZ-PAR-T1', 'ZZ-TEST Teacher One', '01000000011', 'active', NULL, 50.00, now(), now(), FALSE),
 ('a0000000-0000-4000-8000-000000000002', 'ZZ-PAR-T2', 'ZZ-TEST Teacher Two', '01000000012', 'active', NULL, 60.00, now(), now(), FALSE)
ON CONFLICT (id) DO NOTHING;

INSERT INTO circles (id, circle_code, name, teacher_id, monthly_fee, schedule_text, is_active, created_at, updated_at, is_trashed, starts_on) VALUES
 ('b0000000-0000-4000-8000-00000000000a', 'ZZ-PAR-CA', 'ZZ-TEST Circle A', 'a0000000-0000-4000-8000-000000000001', 200.00, 'Mon 10:00', TRUE, now(), now(), FALSE, '2026-01-01'),
 ('b0000000-0000-4000-8000-00000000000b', 'ZZ-PAR-CB', 'ZZ-TEST Circle B', 'a0000000-0000-4000-8000-000000000002', 300.00, 'Tue 11:00', TRUE, now(), now(), FALSE, '2026-01-01')
ON CONFLICT (id) DO NOTHING;

INSERT INTO circle_schedule_slots (id, circle_id, day_of_week, starts_at, duration_minutes, is_active, created_at, is_trashed) VALUES
 ('c0000000-0000-4000-8000-00000000000a', 'b0000000-0000-4000-8000-00000000000a', 1, '10:00', 60, TRUE, now(), FALSE),
 ('c0000000-0000-4000-8000-00000000000b', 'b0000000-0000-4000-8000-00000000000b', 2, '11:00', 60, TRUE, now(), FALSE)
ON CONFLICT (id) DO NOTHING;

INSERT INTO students (id, student_code, full_name, phone, guardian_name, guardian_phone, joined_on, status, notes, created_at, updated_at, age_years, is_trashed) VALUES
 ('d0000000-0000-4000-8000-000000000001', 'ZZ-PAR-S1', 'ZZ-TEST Student One', '01000000021', 'ZZ-TEST Guardian', '01000000031', '2026-01-01', 'active', NULL, now(), now(), 12, FALSE),
 ('d0000000-0000-4000-8000-000000000002', 'ZZ-PAR-S2', 'ZZ-TEST Student Two', '01000000022', 'ZZ-TEST Guardian', '01000000032', '2026-01-01', 'active', NULL, now(), now(), 11, FALSE),
 ('d0000000-0000-4000-8000-000000000003', 'ZZ-PAR-S3', 'ZZ-TEST Student Three', '01000000023', 'ZZ-TEST Guardian', '01000000033', '2026-01-01', 'active', NULL, now(), now(), 10, FALSE)
ON CONFLICT (id) DO NOTHING;

INSERT INTO circle_enrollments (id, student_id, circle_id, starts_on, ends_on, agreed_monthly_fee, status, created_at, is_trashed) VALUES
 ('e0000000-0000-4000-8000-000000000001', 'd0000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-00000000000a', '2026-01-01', NULL, 200.00, 'active', now(), FALSE),
 ('e0000000-0000-4000-8000-000000000002', 'd0000000-0000-4000-8000-000000000002', 'b0000000-0000-4000-8000-00000000000a', '2026-01-01', NULL, 200.00, 'active', now(), FALSE),
 ('e0000000-0000-4000-8000-000000000003', 'd0000000-0000-4000-8000-000000000003', 'b0000000-0000-4000-8000-00000000000b', '2026-01-01', NULL, 300.00, 'active', now(), FALSE)
ON CONFLICT (id) DO NOTHING;

-- January charges: enrollment 3 has none (it shows as "without charge" and in the entry options).
INSERT INTO monthly_charges (id, enrollment_id, billing_month, amount_due, note, created_at, is_trashed) VALUES
 ('f0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000001', '2026-01-01', 200.00, 'ZZ-PAR charge one', now(), FALSE),
 ('f0000000-0000-4000-8000-000000000002', 'e0000000-0000-4000-8000-000000000002', '2026-01-01', 200.00, 'ZZ-PAR charge two', now(), FALSE)
ON CONFLICT (id) DO NOTHING;

INSERT INTO payments (id, monthly_charge_id, amount, paid_at, method, reference, note, recorded_by, created_at, is_trashed) VALUES
 ('91000000-0000-4000-8000-000000000001', 'f0000000-0000-4000-8000-000000000001', 120.00, '2026-01-10 09:00+02', 'cash', 'ZZ-PAR-P1', 'partial', (SELECT id FROM app_users WHERE username='zz_parity_owner'), now(), FALSE),
 ('91000000-0000-4000-8000-000000000002', 'f0000000-0000-4000-8000-000000000002', 200.00, '2026-01-11 09:00+02', 'cash', 'ZZ-PAR-P2', 'full', (SELECT id FROM app_users WHERE username='zz_parity_owner'), now(), FALSE)
ON CONFLICT (id) DO NOTHING;

INSERT INTO advertising_expenses (id, circle_id, platform, start_date, days_count, daily_cost, note, recorded_by, created_at, is_trashed) VALUES
 ('92000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-00000000000a', 'ZZ-TEST', '2026-01-10', 5, 10.50, 'ZZ-PAR ad', (SELECT id FROM app_users WHERE username='zz_parity_owner'), now(), FALSE)
ON CONFLICT (id) DO NOTHING;

INSERT INTO operating_expenses (id, expense_date, category, description, amount, circle_id, note, recorded_by, created_at, updated_at, is_trashed) VALUES
 ('93000000-0000-4000-8000-000000000001', '2026-01-05', 'ZZ-TEST', 'ZZ-PAR linked expense', 75.25, 'b0000000-0000-4000-8000-00000000000b', NULL, (SELECT id FROM app_users WHERE username='zz_parity_owner'), now(), now(), FALSE),
 ('93000000-0000-4000-8000-000000000002', '2026-01-20', 'ZZ-TEST', 'ZZ-PAR school expense', 40.00, NULL, NULL, (SELECT id FROM app_users WHERE username='zz_parity_owner'), now(), now(), FALSE)
ON CONFLICT (id) DO NOTHING;

-- Teacher attendance in January: two present sessions in circle A (one short) and one absence in B.
INSERT INTO teacher_attendance (id, schedule_slot_id, circle_id, teacher_id, session_date, scheduled_start, duration_minutes, status, hourly_rate_snapshot, payable_amount, note, marked_by, marked_at, is_trashed, actual_duration_minutes, pay_basis, overtime_minutes, undertime_minutes) VALUES
 ('94000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-00000000000a', 'b0000000-0000-4000-8000-00000000000a', 'a0000000-0000-4000-8000-000000000001', '2026-01-05', '10:00', 60, 'present', 50.00, 50.00, 'ZZ-PAR', (SELECT id FROM app_users WHERE username='zz_parity_owner'), now(), FALSE, 60, 'actual', 0, 0),
 ('94000000-0000-4000-8000-000000000002', 'c0000000-0000-4000-8000-00000000000a', 'b0000000-0000-4000-8000-00000000000a', 'a0000000-0000-4000-8000-000000000001', '2026-01-12', '10:00', 60, 'present', 50.00, 37.50, 'ZZ-PAR', (SELECT id FROM app_users WHERE username='zz_parity_owner'), now(), FALSE, 45, 'actual', 0, 15),
 ('94000000-0000-4000-8000-000000000003', 'c0000000-0000-4000-8000-00000000000b', 'b0000000-0000-4000-8000-00000000000b', 'a0000000-0000-4000-8000-000000000002', '2026-01-06', '11:00', 60, 'absent', 60.00, 0.00, 'ZZ-PAR', (SELECT id FROM app_users WHERE username='zz_parity_owner'), now(), FALSE, NULL, 'actual', 0, 0)
ON CONFLICT (id) DO NOTHING;

INSERT INTO collection_reports (id, title, billing_month, snapshot, saved_by, created_at, is_trashed) VALUES
 ('95000000-0000-4000-8000-000000000001', 'ZZ-PAR report', '2026-01-01', '{"billingMonth":"2026-01","totalDue":400.00,"totalPaid":320.00,"rowCount":2}'::jsonb, (SELECT id FROM app_users WHERE username='zz_parity_owner'), '2026-01-31 12:00+02', FALSE)
ON CONFLICT (id) DO NOTHING;

-- February 2026 charges that differ from the agreed fee (charge audit): enrollment 1 pays 150 of 200,
-- enrollment 3 (circle B) is billed 350 against 300.
INSERT INTO monthly_charges (id, enrollment_id, billing_month, amount_due, note, created_at, is_trashed) VALUES
 ('f0000000-0000-4000-8000-000000000003', 'e0000000-0000-4000-8000-000000000001', '2026-02-01', 150.00, 'ZZ-PAR discount', now(), FALSE),
 ('f0000000-0000-4000-8000-000000000004', 'e0000000-0000-4000-8000-000000000003', '2026-02-01', 350.00, 'ZZ-PAR surcharge', now(), FALSE)
ON CONFLICT (id) DO NOTHING;

-- Student attendance with notes (teacher notes screen, student history) and notes on a student and a teacher.
INSERT INTO student_attendance (id, schedule_slot_id, enrollment_id, session_date, status, note, marked_by, marked_at, is_trashed) VALUES
 ('96000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-00000000000a', 'e0000000-0000-4000-8000-000000000001', '2026-01-05', 'present', 'ZZ-PAR student note one', (SELECT id FROM app_users WHERE username='zz_parity_owner'), '2026-01-05 10:40+02', FALSE),
 ('96000000-0000-4000-8000-000000000002', 'c0000000-0000-4000-8000-00000000000a', 'e0000000-0000-4000-8000-000000000002', '2026-01-05', 'absent', 'ZZ-PAR absent note', (SELECT id FROM app_users WHERE username='zz_parity_owner'), '2026-01-05 10:41+02', FALSE),
 ('96000000-0000-4000-8000-000000000003', 'c0000000-0000-4000-8000-00000000000b', 'e0000000-0000-4000-8000-000000000003', '2026-01-06', 'excused', NULL, (SELECT id FROM app_users WHERE username='zz_parity_owner'), '2026-01-06 11:40+02', FALSE)
ON CONFLICT (id) DO NOTHING;

INSERT INTO student_notes (id, student_id, note_text, created_by, created_at, is_trashed) VALUES
 ('97000000-0000-4000-8000-000000000001', 'd0000000-0000-4000-8000-000000000001', 'ZZ-PAR student note', (SELECT id FROM app_users WHERE username='zz_parity_owner'), '2026-01-08 12:00+02', FALSE)
ON CONFLICT (id) DO NOTHING;

INSERT INTO teacher_notes (id, teacher_id, note_text, created_by, created_at, is_trashed) VALUES
 ('98000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000001', 'ZZ-PAR teacher note', (SELECT id FROM app_users WHERE username='zz_parity_owner'), '2026-01-08 12:05+02', FALSE)
ON CONFLICT (id) DO NOTHING;

-- Three audit rows in December 2025 (the audit-log cases read that month, so the answer never moves).
-- One carries a secret-looking key and money fields that the screen must hide.
INSERT INTO audit_log (id, actor_user_id, actor_display_name, action_code, entity_type, entity_id, occurred_at, details, before_data, after_data, request_path, http_method, can_restore) VALUES
 (880000001, (SELECT id FROM app_users WHERE username='zz_parity_owner'), 'ZZ-PAR actor', 'student.update', 'students', 'd0000000-0000-4000-8000-000000000001', '2025-12-10 10:00+02',
  '{"path":"/api/students/d0000000-0000-4000-8000-000000000001","method":"PUT","request":{"fullName":"ZZ","accountPassword":"ZZ-PAR-secret","hourlyRate":50}}'::jsonb,
  '{"full_name":"ZZ before","monthly_fee":200,"password_hash":"ZZ-PAR-hash"}'::jsonb, '{"full_name":"ZZ after","monthly_fee":250}'::jsonb, '/api/students/d0000000-0000-4000-8000-000000000001', 'PUT', FALSE),
 (880000002, (SELECT id FROM app_users WHERE username='zz_parity_owner'), NULL, 'payment.create', 'payment', '91000000-0000-4000-8000-000000000001', '2025-12-11 11:00+02',
  '{"amount":120.5,"note":"ZZ-PAR payment"}'::jsonb, NULL, NULL, '/api/payments', 'POST', FALSE),
 (880000003, NULL, NULL, 'system.job', 'system', NULL, '2025-12-12 12:00+02', '{}'::jsonb, NULL, NULL, NULL, NULL, FALSE)
ON CONFLICT (id) DO NOTHING;

INSERT INTO school_settings (id, teacher_notes_banner, teacher_notes_banner_active) VALUES (1, 'ZZ-PAR banner', TRUE)
ON CONFLICT (id) DO UPDATE SET teacher_notes_banner=EXCLUDED.teacher_notes_banner, teacher_notes_banner_active=EXCLUDED.teacher_notes_banner_active;

-- The restricted accounts see circle A only.
INSERT INTO app_user_scopes (user_id, scope_type, scope_id, created_by) VALUES
 ((SELECT id FROM app_users WHERE username='zz_parity_scoped'), 'circle', 'b0000000-0000-4000-8000-00000000000a', (SELECT id FROM app_users WHERE username='zz_parity_owner')),
 ((SELECT id FROM app_users WHERE username='zz_parity_scoped_manager'), 'circle', 'b0000000-0000-4000-8000-00000000000a', (SELECT id FROM app_users WHERE username='zz_parity_owner'))
ON CONFLICT DO NOTHING;
COMMIT;
