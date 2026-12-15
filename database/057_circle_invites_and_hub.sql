-- 057: Circle Invite Links, Role-Based Join Requests, and Circle Hub (Chat + Content/Files).

INSERT INTO permissions (code, name_ar) VALUES
  ('circles.invites.manage', 'إدارة روابط دعوة الحلقات'),
  ('circles.requests.approve', 'قبول ورفض طلبات الانضمام للحلقات')
ON CONFLICT (code) DO NOTHING;

-- Backfill new permissions for existing admins and supervisors so they immediately have access.
INSERT INTO user_permissions (user_id, permission_code)
SELECT u.id, p.code
FROM app_users u
CROSS JOIN (VALUES ('circles.invites.manage'), ('circles.requests.approve')) AS p(code)
WHERE u.role_code IN ('admin', 'supervisor')
   OR EXISTS (SELECT 1 FROM user_permissions up WHERE up.user_id = u.id AND up.permission_code IN ('users.manage', 'circles.edit', 'supervisor.portal'))
ON CONFLICT DO NOTHING;

ALTER TABLE circles
  ADD COLUMN IF NOT EXISTS invite_code VARCHAR(32),
  ADD COLUMN IF NOT EXISTS invite_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS chat_locked BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS description TEXT;

-- Populate deterministic-length random-looking invite codes for existing circles.
UPDATE circles
SET invite_code = lower(substr(md5(id::text || '-' || clock_timestamp()::text || '-' || random()::text), 1, 10))
WHERE invite_code IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS ux_circles_invite_code
  ON circles (invite_code)
  WHERE invite_code IS NOT NULL;

CREATE TABLE IF NOT EXISTS circle_join_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  circle_id UUID NOT NULL REFERENCES circles(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  student_id UUID NULL REFERENCES students(id) ON DELETE SET NULL,
  note TEXT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'rejected', 'cancelled')),
  reviewed_by_user_id UUID NULL REFERENCES app_users(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ NULL,
  review_note TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS ux_circle_join_requests_pending
  ON circle_join_requests (circle_id, user_id)
  WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS idx_circle_join_requests_circle_status
  ON circle_join_requests (circle_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_circle_join_requests_user
  ON circle_join_requests (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS circle_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  circle_id UUID NOT NULL REFERENCES circles(id) ON DELETE CASCADE,
  author_user_id UUID NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  author_name VARCHAR(160) NOT NULL,
  author_role VARCHAR(32) NOT NULL DEFAULT 'student',
  body TEXT NOT NULL,
  is_pinned BOOLEAN NOT NULL DEFAULT FALSE,
  is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_circle_messages_circle_created
  ON circle_messages (circle_id, created_at DESC)
  WHERE is_deleted = FALSE;

CREATE TABLE IF NOT EXISTS circle_posts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  circle_id UUID NOT NULL REFERENCES circles(id) ON DELETE CASCADE,
  author_user_id UUID NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  author_name VARCHAR(160) NOT NULL,
  author_role VARCHAR(32) NOT NULL DEFAULT 'teacher',
  kind VARCHAR(24) NOT NULL DEFAULT 'announcement'
    CHECK (kind IN ('announcement', 'lesson', 'assignment', 'resource')),
  title VARCHAR(200) NOT NULL,
  body TEXT NULL,
  link_url VARCHAR(500) NULL,
  attachment_name VARCHAR(200) NULL,
  attachment_mime VARCHAR(120) NULL,
  attachment_size BIGINT NULL,
  attachment_storage_path VARCHAR(400) NULL,
  is_pinned BOOLEAN NOT NULL DEFAULT FALSE,
  is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_circle_posts_circle_created
  ON circle_posts (circle_id, is_pinned DESC, created_at DESC)
  WHERE is_deleted = FALSE;
