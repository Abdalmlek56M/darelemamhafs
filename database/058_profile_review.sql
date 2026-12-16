-- A single outstanding request per account. The revision prevents stale forms from
-- acknowledging a later request or overwriting another save. No existing rows rewritten.
ALTER TABLE app_users
  ADD COLUMN IF NOT EXISTS profile_review_requested_at timestamptz,
  ADD COLUMN IF NOT EXISTS profile_revision uuid;

-- Shared by sign-in, profile, directory and invitations. When adding required
-- fields, extend this predicate in a new migration along with the validator.
-- Optional Telegram details never trigger a completion prompt.
CREATE OR REPLACE FUNCTION dar_profile_complete(u app_users)
RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT COALESCE(
    u.profile_completed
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
