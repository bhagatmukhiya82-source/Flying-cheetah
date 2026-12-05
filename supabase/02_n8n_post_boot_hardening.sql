-- =============================================================================
-- n8n Cloud 24x7 — Post-First-Boot Hardening, Autovacuum & Bloat Diagnostics
-- Target Project: https://bxxefcffaohbwpcdnvox.supabase.co
-- Run ONCE in Supabase SQL Editor AFTER n8n completes its first boot & migrations.
-- 100% idempotent — safe to re-run after n8n major version upgrades.
-- =============================================================================

DO $$
DECLARE
    tbl RECORD;
BEGIN
    -- 1. Aggressive autovacuum on high-churn n8n execution tables to prevent
    --    dead-tuple bloat within the 500 MB Supabase Free-tier quota.
    IF to_regclass('n8n_system.execution_entity') IS NOT NULL THEN
        ALTER TABLE n8n_system.execution_entity SET (
            autovacuum_vacuum_scale_factor = 0.05,
            autovacuum_analyze_scale_factor = 0.02,
            autovacuum_vacuum_cost_limit = 1000
        );
    END IF;

    IF to_regclass('n8n_system.execution_data') IS NOT NULL THEN
        ALTER TABLE n8n_system.execution_data SET (
            autovacuum_vacuum_scale_factor = 0.05,
            autovacuum_analyze_scale_factor = 0.02,
            autovacuum_vacuum_cost_limit = 1000
        );
    END IF;

    -- 2. Defense-in-depth Row Level Security (RLS) across all tables in `n8n_system`
    --    Scoped explicitly to `n8n_service` so no unintended role can read/write rows.
    FOR tbl IN
        SELECT tablename
        FROM pg_tables
        WHERE schemaname = 'n8n_system'
    LOOP
        EXECUTE format('ALTER TABLE n8n_system.%I ENABLE ROW LEVEL SECURITY;', tbl.tablename);
        EXECUTE format('DROP POLICY IF EXISTS n8n_service_full_access ON n8n_system.%I;', tbl.tablename);
        EXECUTE format(
            'CREATE POLICY n8n_service_full_access ON n8n_system.%I FOR ALL TO n8n_service USING (true) WITH CHECK (true);',
            tbl.tablename
        );
    END LOOP;
END
$$;

-- 3. Re-enforce PostgREST Data API isolation across all migrated objects
REVOKE ALL ON SCHEMA n8n_system FROM PUBLIC, anon, authenticated, authenticator;
REVOKE ALL ON ALL TABLES IN SCHEMA n8n_system FROM PUBLIC, anon, authenticated, authenticator;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA n8n_system FROM PUBLIC, anon, authenticated, authenticator;
REVOKE ALL ON ALL ROUTINES IN SCHEMA n8n_system FROM PUBLIC, anon, authenticated, authenticator;

-- =============================================================================
-- 4. 500 MB Free-Tier Storage & Dead-Tuple Bloat Monitoring Queries
-- =============================================================================
SELECT
    pg_size_pretty(pg_database_size(current_database())) AS current_db_size,
    '500 MB' AS supabase_free_quota,
    round((pg_database_size(current_database())::numeric / (500 * 1024 * 1024)) * 100, 2) AS pct_of_free_quota;

SELECT
    relname AS table_name,
    pg_size_pretty(pg_total_relation_size(relid)) AS total_size,
    n_live_tup,
    n_dead_tup,
    CASE
        WHEN (n_live_tup + n_dead_tup) > 0
        THEN round((n_dead_tup::numeric / (n_live_tup + n_dead_tup)) * 100, 2)
        ELSE 0
    END AS dead_tuple_pct,
    last_autovacuum,
    last_autoanalyze
FROM pg_stat_user_tables
WHERE schemaname = 'n8n_system'
ORDER BY pg_total_relation_size(relid) DESC;
