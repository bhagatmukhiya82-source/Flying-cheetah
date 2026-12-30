-- =============================================================================
-- Flying Cheetah — Multi-Tenant Instagram Automation Schema (Supabase)
-- Target Project: https://txqtkpxdyoatzdgkcsry.supabase.co
-- Applies strict Row-Level Security (RLS) so each tenant can ONLY access their
-- own connected Instagram accounts, automation rules, and execution logs.
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Connected Instagram Accounts (1-Click Instagram Business Login OAuth)
CREATE TABLE IF NOT EXISTS public.instagram_accounts (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL,
    ig_user_id text NOT NULL,
    username text NOT NULL,
    account_type text NOT NULL DEFAULT 'BUSINESS',
    profile_picture_url text,
    access_token text NOT NULL,
    token_expires_at timestamptz,
    is_mock boolean NOT NULL DEFAULT false,
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT uq_instagram_accounts_user_ig UNIQUE (user_id, ig_user_id)
);

CREATE INDEX IF NOT EXISTS idx_instagram_accounts_user_id
    ON public.instagram_accounts (user_id);
CREATE INDEX IF NOT EXISTS idx_instagram_accounts_ig_user_active
    ON public.instagram_accounts (ig_user_id, is_active)
    WHERE is_active = true;

-- 2. Multi-Tenant Instagram Automation Rules (Reel / Story / DM Triggers)
CREATE TABLE IF NOT EXISTS public.ig_automation_rules (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL,
    ig_account_id uuid REFERENCES public.instagram_accounts(id) ON DELETE CASCADE,
    name text NOT NULL,
    trigger_type text NOT NULL CHECK (
        trigger_type IN ('reel_comment', 'post_comment', 'story_mention', 'direct_dm', 'follow_gate')
    ),
    media_id text NOT NULL DEFAULT 'ALL',
    media_caption text,
    keywords jsonb NOT NULL DEFAULT '[]'::jsonb,
    match_any boolean NOT NULL DEFAULT false,
    public_reply_enabled boolean NOT NULL DEFAULT true,
    public_reply_text text,
    follow_gate_enabled boolean NOT NULL DEFAULT false,
    dm_bubble_1 text NOT NULL,
    dm_bubble_2 text,
    cta_label text CHECK (cta_label IS NULL OR char_length(cta_label) <= 20),
    checkout_url text CHECK (checkout_url IS NULL OR checkout_url ~ '^https://'),
    is_active boolean NOT NULL DEFAULT true,
    trigger_count integer NOT NULL DEFAULT 0,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ig_automation_rules_user_id
    ON public.ig_automation_rules (user_id);
CREATE INDEX IF NOT EXISTS idx_ig_automation_rules_account_active
    ON public.ig_automation_rules (ig_account_id, is_active)
    WHERE is_active = true;
CREATE INDEX IF NOT EXISTS idx_ig_automation_rules_keywords_gin
    ON public.ig_automation_rules USING GIN (keywords);

-- 3. Multi-Tenant Execution & Webhook Audit Logs
CREATE TABLE IF NOT EXISTS public.ig_automation_logs (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL,
    rule_id uuid REFERENCES public.ig_automation_rules(id) ON DELETE SET NULL,
    ig_account_id uuid REFERENCES public.instagram_accounts(id) ON DELETE SET NULL,
    sender_id text,
    sender_username text,
    trigger_type text,
    media_id text,
    incoming_text text,
    detected_intent text,
    execution_mode text NOT NULL DEFAULT 'n8n_live',
    status text NOT NULL DEFAULT 'processed',
    latency_ms integer DEFAULT 0,
    response_payload jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ig_automation_logs_user_created
    ON public.ig_automation_logs (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ig_automation_logs_rule_id
    ON public.ig_automation_logs (rule_id);

-- 4. Meta Data Deletion Callback Tracking Table
CREATE TABLE IF NOT EXISTS public.ig_data_deletion_requests (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    confirmation_code text NOT NULL UNIQUE,
    ig_user_id text NOT NULL,
    status text NOT NULL DEFAULT 'completed',
    details text,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ig_data_deletion_code
    ON public.ig_data_deletion_requests (confirmation_code);

-- =============================================================================
-- 5. Strict Row-Level Security (RLS) & Role Revocations
-- =============================================================================
REVOKE ALL ON public.instagram_accounts FROM anon;
REVOKE ALL ON public.ig_automation_rules FROM anon;
REVOKE ALL ON public.ig_automation_logs FROM anon;
REVOKE ALL ON public.ig_data_deletion_requests FROM anon;

ALTER TABLE public.instagram_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ig_automation_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ig_automation_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ig_data_deletion_requests ENABLE ROW LEVEL SECURITY;

-- instagram_accounts policies
DROP POLICY IF EXISTS ig_accounts_select_own ON public.instagram_accounts;
CREATE POLICY ig_accounts_select_own ON public.instagram_accounts
    FOR SELECT TO authenticated
    USING ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS ig_accounts_insert_own ON public.instagram_accounts;
CREATE POLICY ig_accounts_insert_own ON public.instagram_accounts
    FOR INSERT TO authenticated
    WITH CHECK ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS ig_accounts_update_own ON public.instagram_accounts;
CREATE POLICY ig_accounts_update_own ON public.instagram_accounts
    FOR UPDATE TO authenticated
    USING ((select auth.uid()) = user_id)
    WITH CHECK ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS ig_accounts_delete_own ON public.instagram_accounts;
CREATE POLICY ig_accounts_delete_own ON public.instagram_accounts
    FOR DELETE TO authenticated
    USING ((select auth.uid()) = user_id);

-- ig_automation_rules policies
DROP POLICY IF EXISTS ig_rules_select_own ON public.ig_automation_rules;
CREATE POLICY ig_rules_select_own ON public.ig_automation_rules
    FOR SELECT TO authenticated
    USING ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS ig_rules_insert_own ON public.ig_automation_rules;
CREATE POLICY ig_rules_insert_own ON public.ig_automation_rules
    FOR INSERT TO authenticated
    WITH CHECK ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS ig_rules_update_own ON public.ig_automation_rules;
CREATE POLICY ig_rules_update_own ON public.ig_automation_rules
    FOR UPDATE TO authenticated
    USING ((select auth.uid()) = user_id)
    WITH CHECK ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS ig_rules_delete_own ON public.ig_automation_rules;
CREATE POLICY ig_rules_delete_own ON public.ig_automation_rules
    FOR DELETE TO authenticated
    USING ((select auth.uid()) = user_id);

-- ig_automation_logs policies (read/insert own tenant logs only)
DROP POLICY IF EXISTS ig_logs_select_own ON public.ig_automation_logs;
CREATE POLICY ig_logs_select_own ON public.ig_automation_logs
    FOR SELECT TO authenticated
    USING ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS ig_logs_insert_own ON public.ig_automation_logs;
CREATE POLICY ig_logs_insert_own ON public.ig_automation_logs
    FOR INSERT TO authenticated
    WITH CHECK ((select auth.uid()) = user_id);
