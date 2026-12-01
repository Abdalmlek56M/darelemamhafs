-- Fails unless the application role can read and write a restored database.
-- Usage: psql -v ON_ERROR_STOP=1 -v app_role=<role> -d <restored-db> -f restore-verify.sql
-- Every change is rolled back.
\set ON_ERROR_STOP on
SELECT set_config('dar.app_role', :'app_role', false);

DO $$
DECLARE
  app text := current_setting('dar.app_role');
  missing text;
BEGIN
  SELECT string_agg(t.name || ':' || p.privilege, ', ') INTO missing
  FROM (SELECT format('%I.%I', schemaname, tablename) AS name FROM pg_tables WHERE schemaname = 'public') t
  CROSS JOIN unnest(ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE']) AS p(privilege)
  WHERE NOT has_table_privilege(app, t.name, p.privilege);
  IF missing IS NOT NULL THEN
    RAISE EXCEPTION 'role % lacks table privileges: %', app, left(missing, 500);
  END IF;

  SELECT string_agg(format('%I.%I', sequence_schema, sequence_name), ', ') INTO missing
  FROM information_schema.sequences
  WHERE sequence_schema = 'public'
    AND NOT has_sequence_privilege(app, format('%I.%I', sequence_schema, sequence_name), 'USAGE');
  IF missing IS NOT NULL THEN
    RAISE EXCEPTION 'role % lacks sequence privileges: %', app, left(missing, 500);
  END IF;
END
$$;

BEGIN;
SET LOCAL ROLE :"app_role";
SELECT count(*) FROM app_users;
UPDATE students SET status = status WHERE id = (SELECT id FROM students LIMIT 1);
ROLLBACK;
