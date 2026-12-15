-- 053_security_perf_indexes.sql
-- High-scale academy performance indexes, duplicate open-room race guard, and gender-inclusive permission labels.

-- 1. Close duplicate open LiveKit room race condition per circle.
CREATE UNIQUE INDEX IF NOT EXISTS ux_livekit_rooms_circle_open
    ON livekit_rooms (circle_id)
    WHERE status = 'open';

-- 2. Hot attendance, finance, enrollment, schedule, session & notification composite indexes.
CREATE INDEX IF NOT EXISTS ix_teacher_attendance_circle_date_live
    ON teacher_attendance (circle_id, session_date DESC)
    WHERE is_trashed = FALSE;

CREATE INDEX IF NOT EXISTS ix_teacher_attendance_teacher_date_live
    ON teacher_attendance (teacher_id, session_date DESC)
    WHERE is_trashed = FALSE;

CREATE INDEX IF NOT EXISTS ix_student_attendance_enrollment_date_live
    ON student_attendance (enrollment_id, session_date DESC)
    WHERE is_trashed = FALSE;

CREATE INDEX IF NOT EXISTS ix_payments_charge_live_amount
    ON payments (monthly_charge_id) INCLUDE (amount)
    WHERE is_trashed = FALSE AND voided_at IS NULL;

CREATE INDEX IF NOT EXISTS ix_circle_enrollments_student_circle_live
    ON circle_enrollments (student_id, circle_id)
    WHERE is_trashed = FALSE;

CREATE INDEX IF NOT EXISTS ix_schedule_slots_circle_active_live
    ON circle_schedule_slots (circle_id, is_active, day_of_week, starts_at)
    WHERE is_trashed = FALSE;

CREATE INDEX IF NOT EXISTS ix_monthly_charges_month_enrollment_live
    ON monthly_charges (billing_month, enrollment_id)
    WHERE is_trashed = FALSE AND voided_at IS NULL;

CREATE INDEX IF NOT EXISTS ix_notification_reads_user
    ON notification_reads (user_id, notification_id);

CREATE INDEX IF NOT EXISTS ix_teacher_sessions_circle_status
    ON teacher_sessions (circle_id, status, started_at DESC)
    WHERE status IN ('in_progress', 'awaiting_attendance');

-- 3. Trigram GIN search indexes for fast teacher & circle search at academy scale.
CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE INDEX IF NOT EXISTS ix_teachers_fullname_trgm
    ON teachers USING gin (full_name gin_trgm_ops)
    WHERE is_trashed = FALSE;

CREATE INDEX IF NOT EXISTS ix_circles_name_trgm
    ON circles USING gin (name gin_trgm_ops)
    WHERE is_trashed = FALSE;

-- 4. Gender-inclusive Arabic labels for permissions in DB (additive, safe to re-run).
UPDATE permissions SET name_ar = 'دخول بوابة المعلمين' WHERE code = 'teacher.portal';
UPDATE permissions SET name_ar = 'بدء وإنهاء الحصة (بوابة المعلمين)' WHERE code = 'teacher.session';
UPDATE permissions SET name_ar = 'تسجيل حضور الطلاب (بوابة المعلمين)' WHERE code = 'teacher.attendance';
UPDATE permissions SET name_ar = 'تقديم طلبات الحضور والغياب' WHERE code = 'teacher.requests';
UPDATE permissions SET name_ar = 'عرض جدول المعلمين' WHERE code = 'teacher.calendar';
UPDATE permissions SET name_ar = 'سجل الحصص والأداء (بوابة المعلمين)' WHERE code = 'teacher.history';
UPDATE permissions SET name_ar = 'عرض اشتراكات طلاب الحلقة' WHERE code = 'teacher.subscriptions';
UPDATE permissions SET name_ar = 'دخول بوابة الإشراف' WHERE code = 'supervisor.portal';
UPDATE permissions SET name_ar = 'مراجعة طلبات المعلمين' WHERE code = 'supervisor.requests.review';
UPDATE permissions SET name_ar = 'تعديل مدة أو حضور المعلمين' WHERE code = 'supervisor.attendance.correct';
UPDATE permissions SET name_ar = 'إدارة نطاق الإشراف' WHERE code = 'supervisor.scopes.manage';
UPDATE permissions SET name_ar = 'قراءة بيانات المعلمين' WHERE code = 'teachers.read';
UPDATE permissions SET name_ar = 'إضافة معلمين جدد' WHERE code = 'teachers.create';
UPDATE permissions SET name_ar = 'تعديل بيانات المعلمين' WHERE code = 'teachers.edit';
UPDATE permissions SET name_ar = 'عرض ملاحظات المعلمين' WHERE code = 'teacher_notes.read';
