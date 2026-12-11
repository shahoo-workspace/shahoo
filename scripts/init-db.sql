-- Administrative bootstrap for fresh installs and reviewed ownership upgrades.
-- Run against the intended database with ON_ERROR_STOP=1 and a separate admin login.
\getenv app_user APP_DB_USER
\getenv app_password APP_DB_PASSWORD
\getenv migration_user MIGRATION_DB_USER

BEGIN;
SELECT pg_advisory_xact_lock(814774531042::bigint);
SELECT format($guard$
DO $role_guard$
DECLARE
  app_oid oid := (SELECT oid FROM pg_roles WHERE rolname = %L);
  migration_oid oid := (SELECT oid FROM pg_roles WHERE rolname = %L);
BEGIN
  IF %L = '' OR %s OR %L = '' THEN
    RAISE EXCEPTION 'Runtime user, password and migration owner are required';
  END IF;
  IF %L = CURRENT_USER OR %L = CURRENT_USER OR %L = %L THEN
    RAISE EXCEPTION 'Runtime, migration owner and bootstrap identities must differ';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE oid = app_oid AND rolsuper) THEN
    RAISE EXCEPTION 'Runtime role cannot be a superuser';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE oid = migration_oid AND
      (rolcanlogin OR rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls)) THEN
    RAISE EXCEPTION 'Existing migration owner must be an unprivileged NOLOGIN role';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_auth_members WHERE member IN (app_oid, migration_oid)) THEN
    RAISE EXCEPTION 'Review inherited role memberships before bootstrap';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspowner=app_oid AND nspname <> 'public' AND nspname !~ '^pg_')
     OR EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE c.relowner=app_oid AND n.nspname <> 'public' AND n.nspname !~ '^pg_')
     OR EXISTS (SELECT 1 FROM pg_proc WHERE proowner = app_oid AND NOT (
       pronamespace = 'public'::regnamespace AND proname = 'shahoo_audit_logs_append_only'
       AND pronargs = 0 AND prorettype = 'trigger'::regtype
       AND prolang = (SELECT oid FROM pg_language WHERE lanname = 'plpgsql')
       AND NOT prosecdef AND proconfig IS NULL
       AND regexp_replace(prosrc, '[[:space:]]', '', 'g') = regexp_replace($known_audit$
         begin
           raise exception 'audit_logs is append-only (%% denied)', tg_op using errcode = '42501';
         end;
       $known_audit$, '[[:space:]]', '', 'g')
     ))
     OR EXISTS (SELECT 1 FROM pg_extension WHERE extowner = app_oid)
     OR EXISTS (SELECT 1 FROM pg_type WHERE typowner = app_oid AND typrelid = 0 AND typelem = 0) THEN
    RAISE EXCEPTION 'Review non-public ownership, custom functions, extensions or standalone types before upgrading';
  END IF;
END $role_guard$;
$guard$, :'app_user', :'migration_user', :'app_user', CASE WHEN :'app_password' = '' THEN 'TRUE' ELSE 'FALSE' END, :'migration_user',
  :'app_user', :'migration_user', :'app_user', :'migration_user')
\gexec

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";
SELECT format('CREATE ROLE %I NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS', :'migration_user')
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = :'migration_user')
\gexec
SELECT format('CREATE ROLE %I LOGIN', :'app_user')
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = :'app_user')
\gexec
SELECT format('ALTER ROLE %I WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS PASSWORD %L', :'app_user', :'app_password')
\gexec

-- Transfer only this database's application schema objects. REASSIGN OWNED
-- would also change shared database ownership outside this selected database.
SELECT format('ALTER DATABASE %I OWNER TO %I', current_database(), :'migration_user')
\gexec
SELECT format('ALTER SCHEMA public OWNER TO %I', :'migration_user')
\gexec
SELECT format('ALTER %s %I.%I OWNER TO %I',
  CASE c.relkind WHEN 'v' THEN 'VIEW' WHEN 'm' THEN 'MATERIALIZED VIEW' WHEN 'S' THEN 'SEQUENCE' ELSE 'TABLE' END,
  n.nspname, c.relname, :'migration_user')
FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public' AND c.relowner = (SELECT oid FROM pg_roles WHERE rolname = :'app_user')
  AND c.relkind IN ('r', 'p', 'v', 'm', 'S')
ORDER BY CASE WHEN c.relkind = 'S' THEN 1 ELSE 0 END, c.oid
\gexec

-- Migration 0025 introduced this exact invoker-only trigger function. The
-- guard above rejects any custom/altered body before ownership is transferred.
SELECT format('ALTER FUNCTION public.shahoo_audit_logs_append_only() OWNER TO %I', :'migration_user')
WHERE EXISTS (SELECT 1 FROM pg_proc WHERE pronamespace = 'public'::regnamespace
  AND proname = 'shahoo_audit_logs_append_only' AND pronargs = 0
  AND proowner = (SELECT oid FROM pg_roles WHERE rolname = :'app_user'))
\gexec

-- Create the ledger before default DML grants. Runtime may inspect it, but
-- cannot forge migration completion or remove migration history.
SELECT format('SET ROLE %I', :'migration_user')
\gexec
CREATE TABLE IF NOT EXISTS public._migrations (
  name TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
RESET ROLE;
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM PUBLIC;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM PUBLIC;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
SELECT format('REVOKE CREATE, TEMP ON DATABASE %I FROM PUBLIC', current_database())
\gexec
SELECT format('REVOKE CREATE, TEMP ON DATABASE %I FROM %I', current_database(), :'app_user')
\gexec
SELECT format('GRANT CONNECT ON DATABASE %I TO %I', current_database(), :'app_user')
\gexec
SELECT format('REVOKE CREATE ON SCHEMA public FROM %I', :'app_user')
\gexec
SELECT format('GRANT USAGE ON SCHEMA public TO %I', :'app_user')
\gexec
SELECT format('REVOKE ALL ON ALL TABLES IN SCHEMA public FROM %I', :'app_user')
\gexec
SELECT format('GRANT %s ON TABLE %I.%I TO %I',
  CASE WHEN c.relkind = 'm' OR c.relname = '_migrations' THEN 'SELECT'
       WHEN c.relname = 'audit_logs' THEN 'SELECT, INSERT'
       ELSE 'SELECT, INSERT, UPDATE, DELETE' END,
  n.nspname, c.relname, :'app_user')
FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public' AND c.relkind IN ('r','p','v','m')
\gexec
SELECT format('REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM %I', :'app_user')
\gexec
SELECT format('GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO %I', :'app_user')
\gexec
SELECT format('ALTER DEFAULT PRIVILEGES FOR ROLE %I IN SCHEMA public REVOKE ALL ON TABLES FROM PUBLIC', :'migration_user')
\gexec
SELECT format('ALTER DEFAULT PRIVILEGES FOR ROLE %I IN SCHEMA public REVOKE ALL ON SEQUENCES FROM PUBLIC', :'migration_user')
\gexec
SELECT format('ALTER DEFAULT PRIVILEGES FOR ROLE %I IN SCHEMA public REVOKE ALL ON TABLES FROM %I', :'migration_user', :'app_user')
\gexec
SELECT format('ALTER DEFAULT PRIVILEGES FOR ROLE %I IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO %I', :'migration_user', :'app_user')
\gexec
SELECT format('ALTER DEFAULT PRIVILEGES FOR ROLE %I IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO %I', :'migration_user', :'app_user')
\gexec
SELECT format('ALTER DATABASE %I SET timezone TO %L', current_database(), 'Asia/Tehran')
\gexec
SELECT format('ALTER ROLE %I SET timezone TO %L', :'app_user', 'Asia/Tehran')
\gexec
COMMIT;
