-- The supervisor's student page shows the current (Cairo) month only, while seed.sql keeps its
-- charge in a fixed month for the API matrix. Added for the supervisor matrix alone: the API
-- matrix creates charges of its own and must not meet this one.
\set ON_ERROR_STOP on
INSERT INTO monthly_charges (id, enrollment_id, billing_month, amount_due, note, created_at, is_trashed)
SELECT 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', '44444444-4444-4444-8444-444444444444', m.month, 987654.32, 'P17-SENTINEL-CURRENT', now(), FALSE
FROM (SELECT date_trunc('month', now() AT TIME ZONE 'Africa/Cairo')::date AS month) m
WHERE NOT EXISTS (SELECT 1 FROM monthly_charges c
                  WHERE c.enrollment_id = '44444444-4444-4444-8444-444444444444' AND c.billing_month = m.month);
