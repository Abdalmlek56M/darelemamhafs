-- 052: Unified Fixed-Role RBAC, Explicit Guardian-Student Links, and Self/Google Registration Support.

INSERT INTO permissions (code, name_ar) VALUES
  ('student.portal', 'الدخول إلى بوابة الطالب'),
  ('guardian.portal', 'الدخول إلى بوابة ولي الأمر')
ON CONFLICT (code) DO NOTHING;

ALTER TABLE app_users
  ADD COLUMN IF NOT EXISTS role_code VARCHAR(40),
  ADD COLUMN IF NOT EXISTS registration_source VARCHAR(30) NOT NULL DEFAULT 'admin';

-- Explicit guardian -> student mapping (replaces fragile phone-only matching and eliminates IDOR risks).
CREATE TABLE IF NOT EXISTS guardian_students (
  user_id UUID NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, student_id)
);

CREATE INDEX IF NOT EXISTS idx_guardian_students_student
  ON guardian_students (student_id);

-- Backfill role_code for existing users based on their current permission grants.
UPDATE app_users u
SET role_code = CASE
  WHEN EXISTS (SELECT 1 FROM user_permissions p WHERE p.user_id = u.id AND p.permission_code IN ('users.manage', 'settings.manage', 'dashboard.read')) THEN 'admin'
  WHEN EXISTS (SELECT 1 FROM user_permissions p WHERE p.user_id = u.id AND p.permission_code = 'supervisor.portal') THEN 'supervisor'
  WHEN EXISTS (SELECT 1 FROM user_permissions p WHERE p.user_id = u.id AND p.permission_code = 'teacher.portal') THEN 'teacher'
  WHEN EXISTS (SELECT 1 FROM user_permissions p WHERE p.user_id = u.id AND p.permission_code = 'guardian.portal') THEN 'guardian'
  WHEN EXISTS (SELECT 1 FROM user_permissions p WHERE p.user_id = u.id AND p.permission_code = 'student.portal') THEN 'student'
  ELSE 'student'
END
WHERE role_code IS NULL;
