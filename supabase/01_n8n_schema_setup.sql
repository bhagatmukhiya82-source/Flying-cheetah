-- =============================================================================
-- n8n Cloud 24x7 — Pre-Boot Supabase Schema & Least-Privilege Role Setup
-- Target Project: https://bxxefcffaohbwpcdnvox.supabase.co
-- Run ONCE in Supabase SQL Editor BEFORE booting n8n for the first time.
--
-- IMPORTANT:
-- 1. Replace <STRONG_N8N_DB_PASSWORD> below with a strong generated password
--    before executing in the Supabase SQL Editor.
-- 2. Do NOT add `n8n_system` to Supabase Dashboard -> Data API -> Exposed schemas
--    (`pgrst.db_schemas`). It must remain completely unexposed to PostgREST.
-- =============================================================================

-- 1. Create dedicated least-privilege role `n8n_service` (non-superuser)
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'n8n_service') THEN
        CREATE ROLE n8n_service WITH
            LOGIN
            PASSWORD '<STRONG_N8N_DB_PASSWORD>'
            NOSUPERUSER
            NOCREATEDB
            NOCREATEROLE
            NOINHERIT
            CONNECTION LIMIT 15;
    END IF;
END
$$;

-- Allow Supabase admin `postgres` to inspect/manage objects owned by `n8n_service`
GRANT n8n_service TO postgres;

-- 2. Create isolated schema owned by `n8n_service`
CREATE SCHEMA IF NOT EXISTS n8n_system AUTHORIZATION n8n_service;

-- 3. Configure safe search_path and lock/timeout guardrails on `n8n_service`
ALTER ROLE n8n_service SET search_path = n8n_system, extensions, public;
ALTER ROLE n8n_service SET idle_in_transaction_session_timeout = '30s';
ALTER ROLE n8n_service SET statement_timeout = '60s';

-- 4. Grant schema & object privileges exclusively to `n8n_service`
GRANT USAGE, CREATE ON SCHEMA n8n_system TO n8n_service;
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA n8n_system TO n8n_service;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA n8n_system TO n8n_service;

-- Allow reading Supabase-managed extensions schema (e.g., uuid-ossp, pgcrypto)
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'extensions') THEN
        GRANT USAGE ON SCHEMA extensions TO n8n_service;
    END IF;
END
$$;

-- 5. Strict PostgREST Data API isolation: revoke ALL access from PUBLIC & API roles
REVOKE ALL ON SCHEMA n8n_system FROM PUBLIC, anon, authenticated, authenticator, service_role;
REVOKE ALL ON ALL TABLES IN SCHEMA n8n_system FROM PUBLIC, anon, authenticated, authenticator, service_role;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA n8n_system FROM PUBLIC, anon, authenticated, authenticator, service_role;
REVOKE ALL ON ALL ROUTINES IN SCHEMA n8n_system FROM PUBLIC, anon, authenticated, authenticator, service_role;

-- Ensure future tables/sequences/functions created by postgres or n8n_service
-- in `n8n_system` are NEVER automatically exposed to PUBLIC or PostgREST roles
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA n8n_system
    REVOKE ALL ON TABLES FROM PUBLIC, anon, authenticated, authenticator, service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA n8n_system
    REVOKE ALL ON SEQUENCES FROM PUBLIC, anon, authenticated, authenticator, service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA n8n_system
    REVOKE ALL ON FUNCTIONS FROM PUBLIC, anon, authenticated, authenticator, service_role;

ALTER DEFAULT PRIVILEGES FOR ROLE n8n_service IN SCHEMA n8n_system
    REVOKE ALL ON TABLES FROM PUBLIC, anon, authenticated, authenticator, service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA n8n_system
    GRANT ALL ON TABLES TO n8n_service;
ALTER DEFAULT PRIVILEGES FOR ROLE n8n_service IN SCHEMA n8n_system
    REVOKE ALL ON SEQUENCES FROM PUBLIC, anon, authenticated, authenticator, service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE n8n_service IN SCHEMA n8n_system
    REVOKE ALL ON FUNCTIONS FROM PUBLIC, anon, authenticated, authenticator, service_role;

-- =============================================================================
-- 6. Verification Queries (Inspect results in SQL Editor output)
-- =============================================================================
SELECT
    rolname,
    rolsuper,
    rolcreatedb,
    rolcreaterole,
    rolinherit,
    rolconnlimit,
    rolconfig
FROM pg_roles
WHERE rolname = 'n8n_service';

SELECT
    nspname AS schema_name,
    pg_get_userbyid(nspowner) AS owner,
    nspacl
FROM pg_namespace
WHERE nspname = 'n8n_system';

-- Confirm `pgrst.db_schemas` for `authenticator` does NOT include `n8n_system`
SELECT
    rolname,
    rolconfig
FROM pg_roles
WHERE rolname = 'authenticator';
