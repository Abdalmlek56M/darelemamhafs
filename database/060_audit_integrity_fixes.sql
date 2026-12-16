-- 060_audit_integrity_fixes.sql
-- Fixes discovered during the 100% full-stack audit (2026-12-16):
-- 1. Rebuild uq_circle_enrollments_active_student_circle with AND is_trashed = FALSE
--    so trashing an active enrollment never blocks re-enrolling the same student.
-- 2. Fix dar_resolve_paid_notification() so voided or trashed monthly_charges resolve
--    their unpaid notification instead of keeping/reopening it.
-- 3. Backfill legacy non-children circles with NULL audience_gender to 'female'.

BEGIN;

DROP INDEX IF EXISTS uq_circle_enrollments_active_student_circle;
CREATE UNIQUE INDEX uq_circle_enrollments_active_student_circle
    ON circle_enrollments (student_id, circle_id)
    WHERE status = 'active' AND is_trashed = FALSE;

CREATE OR REPLACE FUNCTION dar_resolve_paid_notification() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
    charge UUID;
    due NUMERIC(12,2);
    paid NUMERIC(12,2);
    is_live BOOLEAN;
BEGIN
    IF TG_TABLE_NAME = 'monthly_charges' THEN
        charge := NEW.id;
    ELSIF TG_OP = 'DELETE' THEN
        charge := OLD.monthly_charge_id;
    ELSE
        charge := NEW.monthly_charge_id;
    END IF;

    SELECT amount_due, (is_trashed = FALSE AND voided_at IS NULL)
    INTO due, is_live
    FROM monthly_charges
    WHERE id = charge;

    IF due IS NULL OR NOT COALESCE(is_live, FALSE) THEN
        UPDATE notifications
        SET status='resolved', resolved_at=now(), resolution_note='تم إلغاء الاستحقاق أو نقله للمهملات'
        WHERE dedupe_key = 'unpaid:' || charge AND status = 'open';
        RETURN COALESCE(NEW, OLD);
    END IF;

    SELECT COALESCE(SUM(amount), 0) INTO paid
    FROM payments
    WHERE monthly_charge_id = charge AND is_trashed = FALSE AND voided_at IS NULL;

    IF paid >= due THEN
        UPDATE notifications
        SET status='resolved', resolved_at=now(), resolution_note='تم سداد الاشتراك بالكامل'
        WHERE dedupe_key = 'unpaid:' || charge AND status = 'open';
    ELSE
        UPDATE notifications
        SET status='open', resolved_at=NULL, resolved_by=NULL, resolution_note=NULL
        WHERE dedupe_key = 'unpaid:' || charge AND status = 'resolved';
    END IF;

    RETURN COALESCE(NEW, OLD);
END $$;

UPDATE circles
SET audience_gender = 'female'
WHERE audience_gender IS NULL
  AND is_children = FALSE;

COMMIT;
