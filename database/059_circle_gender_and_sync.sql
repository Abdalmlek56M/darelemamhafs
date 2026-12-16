-- 059: Circle audience gender segregation, mandatory gender in profile completion,
-- and one-time safe backfill to repair legacy role_code / gender drift between app_users, students, and teachers.

-- 1. Circle audience gender ('female' = women/girls, 'male' = men/boys, NULL = unspecified/legacy).
ALTER TABLE circles
    ADD COLUMN IF NOT EXISTS audience_gender TEXT NULL;

ALTER TABLE circles
    DROP CONSTRAINT IF EXISTS circles_audience_gender_check,
    ADD CONSTRAINT circles_audience_gender_check CHECK (audience_gender IS NULL OR audience_gender IN ('male', 'female'));

-- 2. Require gender ('male' | 'female') in dar_profile_complete so every user specifies gender
--    during onboarding or profile review, enabling accurate circle visibility filtering.
CREATE OR REPLACE FUNCTION dar_profile_complete(u app_users)
RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT COALESCE(
    u.profile_completed
    AND u.gender IN ('male', 'female')
    AND length(btrim(u.first_name)) BETWEEN 2 AND 80
    AND length(btrim(u.middle_name)) BETWEEN 2 AND 80
    AND length(btrim(u.last_name)) BETWEEN 2 AND 80
    AND length(btrim(u.country)) BETWEEN 2 AND 80
    AND length(btrim(u.nationality)) BETWEEN 2 AND 80
    AND u.date_of_birth BETWEEN ((now() AT TIME ZONE 'UTC')::date - interval '110 years')
                            AND ((now() AT TIME ZONE 'UTC')::date - interval '4 years')
    AND length(regexp_replace(u.phone, '[^0-9]', '', 'g')) BETWEEN 7 AND 18
    AND (u.is_whatsapp_confirmed OR length(regexp_replace(u.whatsapp_phone, '[^0-9]', '', 'g')) BETWEEN 7 AND 18)
    AND length(btrim(u.native_language)) BETWEEN 2 AND 60
    AND u.marital_status IN ('single', 'married', 'divorced', 'widowed', 'prefer_not_to_say'),
    FALSE);
$$;

-- 3. Safe idempotent backfill for legacy rows created via LinkedAccounts without role_code.
UPDATE app_users u
SET role_code = CASE
    WHEN u.teacher_id IS NOT NULL THEN 'teacher'
    WHEN u.student_id IS NOT NULL THEN 'student'
    WHEN EXISTS (SELECT 1 FROM guardian_students gs WHERE gs.user_id = u.id) THEN 'guardian'
    WHEN EXISTS (SELECT 1 FROM user_permissions up WHERE up.user_id = u.id AND up.permission_code = 'users.manage') THEN 'admin'
    WHEN EXISTS (SELECT 1 FROM user_permissions up WHERE up.user_id = u.id AND up.permission_code LIKE 'supervisor.%') THEN 'supervisor'
    ELSE 'student'
END
WHERE u.role_code IS NULL;

-- 4. Safe idempotent gender backfill between app_users <-> students and app_users <-> teachers (only fills NULLs).
UPDATE students s
SET gender = u.gender, updated_at = now()
FROM app_users u
WHERE u.student_id = s.id AND s.gender IS NULL AND u.gender IN ('male', 'female');

UPDATE app_users u
SET gender = s.gender, updated_at = now()
FROM students s
WHERE u.student_id = s.id AND u.gender IS NULL AND s.gender IN ('male', 'female');

UPDATE teachers t
SET gender = u.gender, updated_at = now()
FROM app_users u
WHERE u.teacher_id = t.id AND t.gender IS NULL AND u.gender IN ('male', 'female');

UPDATE app_users u
SET gender = t.gender, updated_at = now()
FROM teachers t
WHERE u.teacher_id = t.id AND u.gender IS NULL AND t.gender IN ('male', 'female');
