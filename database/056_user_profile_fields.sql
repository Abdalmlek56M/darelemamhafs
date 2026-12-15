-- 056: Structured user profile fields for 2-step self-registration & Google onboarding.

ALTER TABLE app_users
  ADD COLUMN IF NOT EXISTS first_name VARCHAR(80),
  ADD COLUMN IF NOT EXISTS middle_name VARCHAR(80),
  ADD COLUMN IF NOT EXISTS last_name VARCHAR(80),
  ADD COLUMN IF NOT EXISTS country VARCHAR(80),
  ADD COLUMN IF NOT EXISTS nationality VARCHAR(80),
  ADD COLUMN IF NOT EXISTS date_of_birth DATE,
  ADD COLUMN IF NOT EXISTS phone VARCHAR(40),
  ADD COLUMN IF NOT EXISTS is_whatsapp_confirmed BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS whatsapp_phone VARCHAR(40),
  ADD COLUMN IF NOT EXISTS telegram_handle VARCHAR(80),
  ADD COLUMN IF NOT EXISTS native_language VARCHAR(60),
  ADD COLUMN IF NOT EXISTS marital_status VARCHAR(40),
  ADD COLUMN IF NOT EXISTS profile_completed BOOLEAN NOT NULL DEFAULT FALSE;

-- Preserve seamless access for all existing accounts (admins, supervisors, teachers, previously registered users).
UPDATE app_users
SET profile_completed = TRUE
WHERE profile_completed = FALSE;

CREATE INDEX IF NOT EXISTS idx_app_users_phone
  ON app_users (phone)
  WHERE phone IS NOT NULL;
