-- Fills the circle/teacher scope of notifications created before the scope columns were
-- written (or by code paths that did not set them), so restricted supervisors stop seeing
-- other circles' alerts. Additive data fill only: rows that already have a scope, rows whose
-- target cannot be found, and every other column stay as they are.

UPDATE notifications n
SET scope_circle_id = c.id, scope_teacher_id = c.teacher_id
FROM monthly_charges mc
JOIN circle_enrollments ce ON ce.id = mc.enrollment_id
JOIN circles c ON c.id = ce.circle_id
WHERE n.entity_type = 'monthly_charge' AND n.entity_id = mc.id AND n.scope_circle_id IS NULL;

UPDATE notifications n
SET scope_circle_id = r.circle_id, scope_teacher_id = r.teacher_id
FROM attendance_requests r
WHERE n.entity_type = 'attendance_request' AND n.entity_id = r.id AND n.scope_circle_id IS NULL;

UPDATE notifications n
SET scope_circle_id = c.id, scope_teacher_id = c.teacher_id
FROM student_attendance sa
JOIN circle_enrollments ce ON ce.id = sa.enrollment_id
JOIN circles c ON c.id = ce.circle_id
WHERE n.entity_type = 'student_attendance' AND n.entity_id = sa.id AND n.scope_circle_id IS NULL;

UPDATE notifications n
SET scope_circle_id = ts.circle_id, scope_teacher_id = ts.teacher_id
FROM teacher_sessions ts
WHERE n.entity_type = 'teacher_session' AND n.entity_id = ts.id AND n.scope_circle_id IS NULL;
