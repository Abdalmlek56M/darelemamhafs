-- Every money sum of the school as one JSON document, read only. Used before and after any money write, between the legacy and the new
-- host for the same input, after a restore, and on any database (staging, a scratch restore, later production). Amounts are TEXT with
-- two decimals so nothing is lost to floating point; the reader converts them to whole cents.
-- Live = not trashed and not void. A payment counts for a student only through a live charge (anomalies below must then be zero).
WITH charge AS (
  SELECT mc.id, mc.billing_month, mc.amount_due, mc.is_trashed, mc.voided_at, mc.enrollment_id, s.student_code
  FROM monthly_charges mc
  JOIN circle_enrollments ce ON ce.id = mc.enrollment_id
  JOIN students s ON s.id = ce.student_id
), live_payment AS (
  SELECT p.monthly_charge_id, p.amount FROM payments p WHERE p.is_trashed = FALSE AND p.voided_at IS NULL
), paid_per_charge AS (
  SELECT monthly_charge_id, SUM(amount) AS paid FROM live_payment GROUP BY monthly_charge_id
), live_charge AS (
  SELECT c.*, COALESCE(pp.paid, 0) AS paid FROM charge c LEFT JOIN paid_per_charge pp ON pp.monthly_charge_id = c.id
  WHERE c.is_trashed = FALSE AND c.voided_at IS NULL
), pay_month AS (
  SELECT to_char(c.billing_month, 'YYYY-MM') AS month, SUM(p.amount) AS paid
  FROM live_payment p JOIN live_charge c ON c.id = p.monthly_charge_id GROUP BY 1
), months AS (
  SELECT to_char(billing_month, 'YYYY-MM') AS month, SUM(amount_due) AS due FROM live_charge GROUP BY 1
), spend AS (
  SELECT to_char(expense_date, 'YYYY-MM') AS month, 'operating' AS kind, SUM(amount) AS amount FROM operating_expenses WHERE is_trashed = FALSE GROUP BY 1
  UNION ALL
  SELECT to_char(start_date, 'YYYY-MM'), 'advertising', SUM(total_amount) FROM advertising_expenses WHERE is_trashed = FALSE GROUP BY 1
  UNION ALL
  SELECT to_char(session_date, 'YYYY-MM'), 'teacher', SUM(payable_amount) FROM teacher_attendance WHERE is_trashed = FALSE GROUP BY 1
)
SELECT jsonb_build_object(
  'totals', jsonb_build_object(
    'chargesLive', (SELECT jsonb_build_object('count', count(*), 'sum', COALESCE(SUM(amount_due), 0)::text) FROM charge WHERE is_trashed = FALSE AND voided_at IS NULL),
    'chargesVoid', (SELECT jsonb_build_object('count', count(*), 'sum', COALESCE(SUM(amount_due), 0)::text) FROM charge WHERE is_trashed = FALSE AND voided_at IS NOT NULL),
    'chargesTrashed', (SELECT jsonb_build_object('count', count(*), 'sum', COALESCE(SUM(amount_due), 0)::text) FROM charge WHERE is_trashed = TRUE),
    'paymentsLive', (SELECT jsonb_build_object('count', count(*), 'sum', COALESCE(SUM(amount), 0)::text) FROM payments WHERE is_trashed = FALSE AND voided_at IS NULL),
    'paymentsVoid', (SELECT jsonb_build_object('count', count(*), 'sum', COALESCE(SUM(amount), 0)::text) FROM payments WHERE is_trashed = FALSE AND voided_at IS NOT NULL),
    'paymentsTrashed', (SELECT jsonb_build_object('count', count(*), 'sum', COALESCE(SUM(amount), 0)::text) FROM payments WHERE is_trashed = TRUE),
    'operating', (SELECT jsonb_build_object('count', count(*), 'sum', COALESCE(SUM(amount), 0)::text) FROM operating_expenses WHERE is_trashed = FALSE),
    'advertising', (SELECT jsonb_build_object('count', count(*), 'sum', COALESCE(SUM(total_amount), 0)::text) FROM advertising_expenses WHERE is_trashed = FALSE),
    'teacherPayable', (SELECT jsonb_build_object('count', count(*), 'sum', COALESCE(SUM(payable_amount), 0)::text) FROM teacher_attendance WHERE is_trashed = FALSE),
    'collectionReports', (SELECT jsonb_build_object('count', count(*), 'sum', '0.00') FROM collection_reports WHERE is_trashed = FALSE)
  ),
  'perStudent', (SELECT COALESCE(jsonb_object_agg(student_code, jsonb_build_object(
      'due', due::text, 'paid', paid::text, 'balance', (due - paid)::text, 'charges', charges)), '{}'::jsonb)
    FROM (SELECT student_code, SUM(amount_due) AS due, SUM(paid) AS paid, count(*) AS charges FROM live_charge GROUP BY student_code) x),
  'perMonth', (SELECT COALESCE(jsonb_object_agg(m.month, jsonb_build_object(
      'due', m.due::text, 'paid', COALESCE(pm.paid, 0)::text,
      'operating', COALESCE((SELECT SUM(amount) FROM spend s WHERE s.month = m.month AND s.kind = 'operating'), 0)::text,
      'advertising', COALESCE((SELECT SUM(amount) FROM spend s WHERE s.month = m.month AND s.kind = 'advertising'), 0)::text,
      'teacher', COALESCE((SELECT SUM(amount) FROM spend s WHERE s.month = m.month AND s.kind = 'teacher'), 0)::text)), '{}'::jsonb)
    FROM (SELECT month, due FROM months UNION SELECT month, 0 FROM spend WHERE month NOT IN (SELECT month FROM months)) m
    LEFT JOIN pay_month pm ON pm.month = m.month),
  'perTeacher', (SELECT COALESCE(jsonb_object_agg(teacher_code, months), '{}'::jsonb) FROM (
      SELECT teacher_code, jsonb_object_agg(month, total) AS months FROM (
        SELECT t.teacher_code, to_char(a.session_date, 'YYYY-MM') AS month, SUM(a.payable_amount)::text AS total
        FROM teacher_attendance a JOIN teachers t ON t.id = a.teacher_id WHERE a.is_trashed = FALSE GROUP BY 1, 2) g
      GROUP BY teacher_code) y),
  'audit', (SELECT COALESCE(jsonb_object_agg(action_code, n), '{}'::jsonb) FROM (
      SELECT action_code, count(*) AS n FROM audit_log WHERE action_code ~ '^(charge|payment|operating_expense|advertising|collection)' GROUP BY 1) z),
  'anomalies', jsonb_build_object(
    'overpaidCharges', (SELECT count(*) FROM live_charge WHERE paid > amount_due),
    'livePaymentsOnDeadCharges', (SELECT count(*) FROM live_payment p JOIN charge c ON c.id = p.monthly_charge_id WHERE c.is_trashed = TRUE OR c.voided_at IS NOT NULL),
    'negativeAmounts', (SELECT (SELECT count(*) FROM monthly_charges WHERE amount_due < 0) + (SELECT count(*) FROM payments WHERE amount <= 0)
                               + (SELECT count(*) FROM operating_expenses WHERE amount <= 0) + (SELECT count(*) FROM advertising_expenses WHERE total_amount < 0)),
    'duplicateLiveCharges', (SELECT count(*) FROM (SELECT 1 FROM live_charge GROUP BY enrollment_id, billing_month HAVING count(*) > 1) d),
    'duplicateClientKeys', (SELECT (SELECT count(*) FROM (SELECT 1 FROM payments WHERE client_key IS NOT NULL AND is_trashed = FALSE GROUP BY client_key HAVING count(*) > 1) a)
                                  + (SELECT count(*) FROM (SELECT 1 FROM monthly_charges WHERE client_key IS NOT NULL GROUP BY client_key HAVING count(*) > 1) b))
  ),
  'digests', jsonb_build_object(
    'monthly_charges', (SELECT md5(COALESCE(string_agg(to_jsonb(t)::text, ',' ORDER BY id), '')) FROM monthly_charges t),
    'payments', (SELECT md5(COALESCE(string_agg(to_jsonb(t)::text, ',' ORDER BY id), '')) FROM payments t),
    'operating_expenses', (SELECT md5(COALESCE(string_agg(to_jsonb(t)::text, ',' ORDER BY id), '')) FROM operating_expenses t),
    'advertising_expenses', (SELECT md5(COALESCE(string_agg(to_jsonb(t)::text, ',' ORDER BY id), '')) FROM advertising_expenses t),
    'collection_reports', (SELECT md5(COALESCE(string_agg(to_jsonb(t)::text, ',' ORDER BY id), '')) FROM collection_reports t),
    'teacher_attendance', (SELECT md5(COALESCE(string_agg(to_jsonb(t)::text, ',' ORDER BY id), '')) FROM teacher_attendance t),
    'audit_log', (SELECT md5(COALESCE(string_agg(to_jsonb(t)::text, ',' ORDER BY id), '')) FROM audit_log t)
  )
)::text;
