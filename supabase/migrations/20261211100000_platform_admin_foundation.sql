-- Platform admin, Phase 1: foundation.
--
-- "Platform admin" is the cross-tenant operator role (LeaderSmart staff). It is
-- deliberately NOT a value of user_role and has nothing to do with the tenant
-- owner ("pastor super admin"): tenant roles live on public.users and are
-- untouched here.
--
-- Everything in this file is reachable only through the service role. Both new
-- tables have RLS on and no policies, and every function is revoked from
-- anon/authenticated. The app reaches them from server code that has already
-- passed requirePlatformAdmin(); no client can query them directly.

-- ─────────────────────────────────────────────────────────────────────────
-- 1. Tables
-- ─────────────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.platform_admins (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('owner', 'support')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by UUID REFERENCES auth.users(id)
);

CREATE TABLE IF NOT EXISTS public.platform_audit_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id UUID NOT NULL,
  actor_email TEXT NOT NULL,
  action TEXT NOT NULL,
  target_type TEXT,
  target_id TEXT,
  target_label TEXT,
  details JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS platform_audit_log_created_at_idx
  ON public.platform_audit_log (created_at DESC);
CREATE INDEX IF NOT EXISTS platform_audit_log_action_idx
  ON public.platform_audit_log (action, created_at DESC);
CREATE INDEX IF NOT EXISTS platform_audit_log_actor_idx
  ON public.platform_audit_log (actor_user_id, created_at DESC);

ALTER TABLE public.platform_admins ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.platform_audit_log ENABLE ROW LEVEL SECURITY;
-- No policies: RLS-on-with-nothing is "unreachable from the API" for anon and
-- authenticated. The REVOKE is belt and braces against a future permissive
-- policy being added by mistake.
REVOKE ALL ON public.platform_admins FROM anon, authenticated;
REVOKE ALL ON public.platform_audit_log FROM anon, authenticated;

-- Append-only. There is no edit or delete path in the app; this makes that a
-- property of the table rather than of the app, including for the service role.
CREATE OR REPLACE FUNCTION public.platform_audit_log_immutable()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'platform_audit_log is append-only';
END
$$;

DROP TRIGGER IF EXISTS platform_audit_log_no_update ON public.platform_audit_log;
CREATE TRIGGER platform_audit_log_no_update
  BEFORE UPDATE OR DELETE ON public.platform_audit_log
  FOR EACH ROW EXECUTE FUNCTION public.platform_audit_log_immutable();

DROP TRIGGER IF EXISTS platform_audit_log_no_truncate ON public.platform_audit_log;
CREATE TRIGGER platform_audit_log_no_truncate
  BEFORE TRUNCATE ON public.platform_audit_log
  FOR EACH STATEMENT EXECUTE FUNCTION public.platform_audit_log_immutable();

-- ─────────────────────────────────────────────────────────────────────────
-- 2. Tenant status
-- ─────────────────────────────────────────────────────────────────────────

ALTER TABLE public.churches
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'suspended')),
  ADD COLUMN IF NOT EXISTS suspended_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS suspended_reason TEXT;

-- The tenant's own admins have UPDATE on their church row
-- (senior_pastor_updates_church). Without this guard a suspended owner could
-- PATCH status back to 'active' through the REST API. Only a non-API role
-- (service_role, postgres) may change these three columns.
CREATE OR REPLACE FUNCTION public.churches_guard_status()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF current_user IN ('anon', 'authenticated')
     AND (NEW.status IS DISTINCT FROM OLD.status
          OR NEW.suspended_at IS DISTINCT FROM OLD.suspended_at
          OR NEW.suspended_reason IS DISTINCT FROM OLD.suspended_reason) THEN
    RAISE EXCEPTION 'churches.status can only be changed by the platform';
  END IF;
  RETURN NEW;
END
$$;

DROP TRIGGER IF EXISTS churches_guard_status ON public.churches;
CREATE TRIGGER churches_guard_status
  BEFORE UPDATE ON public.churches
  FOR EACH ROW EXECUTE FUNCTION public.churches_guard_status();

-- ─────────────────────────────────────────────────────────────────────────
-- 3. Test-data purge: one implementation, two entry points
-- ─────────────────────────────────────────────────────────────────────────
--
-- The body that used to live in cleanup_test_data() moves, unchanged apart
-- from taking the church as a parameter, into cleanup_test_data_for_church().
-- cleanup_test_data() keeps its signature, its owner check and its behaviour,
-- and now delegates. The platform calls the inner function with the service
-- role; nobody else can execute it.

CREATE OR REPLACE FUNCTION public.cleanup_test_data_for_church(p_church UUID)
RETURNS TABLE (table_name TEXT, deleted_count BIGINT)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  n BIGINT;
BEGIN
  IF p_church IS NULL THEN
    RAISE EXCEPTION 'cleanup_test_data_for_church: church id required';
  END IF;

  WITH d AS (
    DELETE FROM assignment_responses a
     USING leader_development l
     WHERE l.id = a.leader_development_id
       AND l.church_id = p_church
       AND a.is_test_data
    RETURNING a.id
  ) SELECT count(*) INTO n FROM d;
  RETURN QUERY SELECT 'assignment_responses'::TEXT, n;

  WITH d AS (
    DELETE FROM leader_development
     WHERE church_id = p_church AND is_test_data
    RETURNING id
  ) SELECT count(*) INTO n FROM d;
  RETURN QUERY SELECT 'leader_development'::TEXT, n;

  WITH d AS (
    DELETE FROM branch_reports r
     USING branches b
     WHERE b.id = r.branch_id
       AND b.church_id = p_church
       AND r.is_test_data
    RETURNING r.id
  ) SELECT count(*) INTO n FROM d;
  RETURN QUERY SELECT 'branch_reports'::TEXT, n;

  WITH d AS (
    DELETE FROM zones z
     USING branches b
     WHERE b.id = z.branch_id
       AND b.church_id = p_church
       AND z.is_test_data
    RETURNING z.id
  ) SELECT count(*) INTO n FROM d;
  RETURN QUERY SELECT 'zones'::TEXT, n;

  WITH d AS (
    DELETE FROM events
     WHERE church_id = p_church AND is_test_data
    RETURNING id
  ) SELECT count(*) INTO n FROM d;
  RETURN QUERY SELECT 'events'::TEXT, n;

  WITH d AS (
    DELETE FROM branches
     WHERE church_id = p_church AND is_test_data
    RETURNING id
  ) SELECT count(*) INTO n FROM d;
  RETURN QUERY SELECT 'branches'::TEXT, n;

  WITH d AS (
    DELETE FROM volunteers
     WHERE church_id = p_church AND is_test_data
    RETURNING id
  ) SELECT count(*) INTO n FROM d;
  RETURN QUERY SELECT 'volunteers'::TEXT, n;

  WITH d AS (
    DELETE FROM users
     WHERE church_id = p_church AND is_test_data
    RETURNING id
  ) SELECT count(*) INTO n FROM d;
  RETURN QUERY SELECT 'users'::TEXT, n;
END
$$;

CREATE OR REPLACE FUNCTION public.cleanup_test_data()
RETURNS TABLE (table_name TEXT, deleted_count BIGINT)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_church UUID;
  v_role   TEXT;
BEGIN
  SELECT u.church_id, u.role::text INTO v_church, v_role
    FROM users u WHERE u.id = auth.uid();

  IF v_church IS NULL THEN
    RAISE EXCEPTION 'cleanup_test_data: no tenant for the calling user';
  END IF;
  IF v_role IS DISTINCT FROM 'owner' THEN
    RAISE EXCEPTION 'cleanup_test_data: owner role required, caller is %', v_role;
  END IF;

  RETURN QUERY SELECT * FROM public.cleanup_test_data_for_church(v_church);
END
$$;

-- ─────────────────────────────────────────────────────────────────────────
-- 4. Read models for /platform (service role only)
-- ─────────────────────────────────────────────────────────────────────────

-- One row per tenant. Set-returning so PostgREST can filter, order and range
-- over it (server-side pagination) without a bespoke parameter per filter.
CREATE OR REPLACE FUNCTION public.platform_tenant_summaries()
RETURNS TABLE (
  id UUID,
  name TEXT,
  organization_type TEXT,
  country TEXT,
  city TEXT,
  created_at TIMESTAMPTZ,
  status TEXT,
  suspended_at TIMESTAMPTZ,
  suspended_reason TEXT,
  owner_user_id UUID,
  owner_email TEXT,
  users_count INT,
  volunteers_count INT,
  whatsapp_enabled BOOLEAN,
  whatsapp_configured BOOLEAN,
  last_activity TIMESTAMPTZ
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT
    c.id,
    c.name,
    c.organization_type::text,
    c.country,
    c.city,
    c.created_at,
    c.status,
    c.suspended_at,
    c.suspended_reason,
    o.id AS owner_user_id,
    COALESCE(oa.email, o.email) AS owner_email,
    (SELECT count(*)::int FROM users u WHERE u.church_id = c.id) AS users_count,
    (SELECT count(*)::int FROM volunteers v WHERE v.church_id = c.id) AS volunteers_count,
    COALESCE(w.is_enabled, false) AS whatsapp_enabled,
    (w.church_id IS NOT NULL
      AND w.wamatas_access_token IS NOT NULL
      AND w.wamatas_access_token <> ''
      AND w.wamatas_instance_id IS NOT NULL
      AND w.wamatas_instance_id <> '') AS whatsapp_configured,
    GREATEST(
      c.updated_at,
      (SELECT max(au.last_sign_in_at) FROM users u JOIN auth.users au ON au.id = u.id
        WHERE u.church_id = c.id),
      (SELECT max(l.created_at) FROM audit_log l WHERE l.church_id = c.id)
    ) AS last_activity
  FROM churches c
  LEFT JOIN LATERAL (
    SELECT u.id, u.email FROM users u
     WHERE u.church_id = c.id AND u.role = 'owner'
     ORDER BY u.created_at LIMIT 1
  ) o ON true
  LEFT JOIN auth.users oa ON oa.id = o.id
  LEFT JOIN church_whatsapp_config w ON w.church_id = c.id;
$$;

-- One row per auth account, with the tenant membership attached. public.users
-- has no FK to auth.users, so this is the only place both sides meet.
CREATE OR REPLACE FUNCTION public.platform_user_directory()
RETURNS TABLE (
  user_id UUID,
  email TEXT,
  full_name TEXT,
  created_at TIMESTAMPTZ,
  last_sign_in_at TIMESTAMPTZ,
  email_confirmed_at TIMESTAMPTZ,
  banned_until TIMESTAMPTZ,
  church_id UUID,
  church_name TEXT,
  church_type TEXT,
  tenant_role TEXT,
  is_platform_admin BOOLEAN
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT
    au.id,
    au.email::text,
    COALESCE(u.full_name, au.raw_user_meta_data->>'full_name'),
    au.created_at,
    au.last_sign_in_at,
    au.email_confirmed_at,
    au.banned_until,
    c.id,
    c.name,
    c.organization_type::text,
    u.role::text,
    EXISTS (SELECT 1 FROM platform_admins p WHERE p.user_id = au.id)
  FROM auth.users au
  LEFT JOIN users u ON u.id = au.id
  LEFT JOIN churches c ON c.id = u.church_id;
$$;

CREATE OR REPLACE FUNCTION public.platform_overview()
RETURNS JSONB
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT jsonb_build_object(
    'tenants_total',        (SELECT count(*) FROM churches),
    'tenants_church',       (SELECT count(*) FROM churches WHERE organization_type = 'church'),
    'tenants_ministry',     (SELECT count(*) FROM churches WHERE organization_type = 'ministry'),
    'tenants_new_7d',       (SELECT count(*) FROM churches WHERE created_at >= now() - interval '7 days'),
    'tenants_new_30d',      (SELECT count(*) FROM churches WHERE created_at >= now() - interval '30 days'),
    'tenants_new_prev_30d', (SELECT count(*) FROM churches WHERE created_at >= now() - interval '60 days'
                                                          AND created_at <  now() - interval '30 days'),
    'tenants_suspended',    (SELECT count(*) FROM churches WHERE status = 'suspended'),

    'users_total',          (SELECT count(*) FROM auth.users),
    'users_active_7d',      (SELECT count(*) FROM auth.users WHERE last_sign_in_at >= now() - interval '7 days'),
    'users_active_30d',     (SELECT count(*) FROM auth.users WHERE last_sign_in_at >= now() - interval '30 days'),
    'users_new_30d',        (SELECT count(*) FROM auth.users WHERE created_at >= now() - interval '30 days'),
    'users_new_prev_30d',   (SELECT count(*) FROM auth.users WHERE created_at >= now() - interval '60 days'
                                                            AND created_at <  now() - interval '30 days'),

    'volunteers_total',     (SELECT count(*) FROM volunteers),
    'volunteers_new_30d',   (SELECT count(*) FROM volunteers WHERE created_at >= now() - interval '30 days'),
    'schedules_published_30d', (SELECT count(*) FROM rotation_schedules
                                 WHERE status = 'published' AND published_at >= now() - interval '30 days'),
    'schedules_published_prev_30d', (SELECT count(*) FROM rotation_schedules
                                 WHERE status = 'published'
                                   AND published_at >= now() - interval '60 days'
                                   AND published_at <  now() - interval '30 days'),

    'leaders_in_pipeline',  (SELECT count(*) FROM leader_development WHERE is_active),
    'submissions_pending',  (SELECT count(*) FROM assignment_responses WHERE status = 'submitted'),

    'events_30d',           (SELECT count(*) FROM events WHERE created_at >= now() - interval '30 days'),
    'events_prev_30d',      (SELECT count(*) FROM events WHERE created_at >= now() - interval '60 days'
                                                         AND created_at <  now() - interval '30 days'),
    'branch_reports_submitted_30d', (SELECT count(*) FROM branch_reports
                                      WHERE submitted_at >= now() - interval '30 days'),
    'branch_reports_approved_30d',  (SELECT count(*) FROM branch_reports
                                      WHERE status = 'approved' AND reviewed_at >= now() - interval '30 days'),

    'whatsapp_tenants_enabled', (SELECT count(*) FROM church_whatsapp_config WHERE is_enabled),
    'whatsapp_sent_30d',    (SELECT count(*) FROM whatsapp_send_log
                              WHERE status = 'sent' AND created_at >= now() - interval '30 days'),
    'whatsapp_failed_30d',  (SELECT count(*) FROM whatsapp_send_log
                              WHERE status = 'failed' AND created_at >= now() - interval '30 days'),

    'signups_by_week', (
      SELECT COALESCE(jsonb_agg(jsonb_build_object('week', w.week, 'count', w.n) ORDER BY w.week), '[]'::jsonb)
        FROM (
          SELECT gs::date AS week,
                 (SELECT count(*) FROM churches c
                   WHERE c.created_at >= gs AND c.created_at < gs + interval '7 days') AS n
            FROM generate_series(date_trunc('week', now()) - interval '11 weeks',
                                 date_trunc('week', now()), interval '1 week') gs
        ) w
    ),

    'attention_whatsapp', (
      SELECT COALESCE(jsonb_agg(x ORDER BY x->>'name'), '[]'::jsonb) FROM (
        SELECT jsonb_build_object(
                 'id', c.id, 'name', c.name,
                 'sent', count(*) FILTER (WHERE l.status = 'sent'),
                 'failed', count(*) FILTER (WHERE l.status = 'failed')) AS x
          FROM whatsapp_send_log l JOIN churches c ON c.id = l.church_id
         WHERE l.created_at >= now() - interval '7 days'
         GROUP BY c.id, c.name
        HAVING count(*) FILTER (WHERE l.status = 'failed')::numeric / count(*) > 0.2
      ) s
    ),

    'attention_stalled', (
      SELECT COALESCE(jsonb_agg(jsonb_build_object(
               'id', c.id, 'name', c.name, 'created_at', c.created_at,
               'organization_type', c.organization_type) ORDER BY c.created_at), '[]'::jsonb)
        FROM churches c
       WHERE c.created_at < now() - interval '14 days'
         AND NOT EXISTS (SELECT 1 FROM volunteers v WHERE v.church_id = c.id)
    )
  );
$$;

CREATE OR REPLACE FUNCTION public.platform_whatsapp_health(p_days INT)
RETURNS JSONB
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  WITH l AS (
    SELECT * FROM whatsapp_send_log
     WHERE created_at >= now() - make_interval(days => GREATEST(1, LEAST(p_days, 365)))
  )
  SELECT jsonb_build_object(
    'sent',   (SELECT count(*) FROM l WHERE status = 'sent'),
    'failed', (SELECT count(*) FROM l WHERE status = 'failed'),
    'top_errors', (
      SELECT COALESCE(jsonb_agg(jsonb_build_object('message', e.msg, 'count', e.n) ORDER BY e.n DESC), '[]'::jsonb)
        FROM (
          SELECT left(COALESCE(NULLIF(error_message, ''), '(no message)'), 200) AS msg, count(*) AS n
            FROM l WHERE status = 'failed'
           GROUP BY 1 ORDER BY 2 DESC LIMIT 10
        ) e
    ),
    'per_tenant', (
      SELECT COALESCE(jsonb_agg(t ORDER BY (t->>'failed')::int DESC, t->>'name'), '[]'::jsonb) FROM (
        SELECT jsonb_build_object(
                 'id', c.id,
                 'name', c.name,
                 'organization_type', c.organization_type,
                 'enabled', COALESCE(w.is_enabled, false),
                 'provider', w.provider,
                 'sent', (SELECT count(*) FROM l WHERE l.church_id = c.id AND l.status = 'sent'),
                 'failed', (SELECT count(*) FROM l WHERE l.church_id = c.id AND l.status = 'failed')
               ) AS t
          FROM churches c
          LEFT JOIN church_whatsapp_config w ON w.church_id = c.id
         WHERE w.church_id IS NOT NULL
            OR EXISTS (SELECT 1 FROM l WHERE l.church_id = c.id)
      ) s
    )
  );
$$;

-- ─────────────────────────────────────────────────────────────────────────
-- 5. Execute grants: service role only
-- ─────────────────────────────────────────────────────────────────────────

REVOKE ALL ON FUNCTION public.cleanup_test_data_for_church(UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.platform_tenant_summaries() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.platform_user_directory() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.platform_overview() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.platform_whatsapp_health(INT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.platform_audit_log_immutable() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.churches_guard_status() FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.cleanup_test_data_for_church(UUID) TO service_role;
GRANT EXECUTE ON FUNCTION public.platform_tenant_summaries() TO service_role;
GRANT EXECUTE ON FUNCTION public.platform_user_directory() TO service_role;
GRANT EXECUTE ON FUNCTION public.platform_overview() TO service_role;
GRANT EXECUTE ON FUNCTION public.platform_whatsapp_health(INT) TO service_role;
