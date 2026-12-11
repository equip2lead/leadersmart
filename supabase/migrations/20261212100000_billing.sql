-- Billing: plans, subscriptions, payments.
--
-- Writes happen ONLY from server code with the service role (checkout
-- actions, Stripe/pawaPay webhooks, /platform). Tenants can read their own
-- subscription and payments (owner + admin_pastor, via has_admin_rights());
-- everyone signed in can read the active plan catalogue.

-- ───────────────────────── plans ─────────────────────────
CREATE TABLE IF NOT EXISTS public.plans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE CHECK (code IN ('free', 'standard', 'pro')),
  name TEXT NOT NULL,
  name_fr TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  description_fr TEXT NOT NULL DEFAULT '',
  price_usd_month NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (price_usd_month >= 0),
  price_usd_year NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (price_usd_year >= 0),
  price_xaf_month INTEGER NOT NULL DEFAULT 0 CHECK (price_xaf_month >= 0),
  price_xaf_year INTEGER NOT NULL DEFAULT 0 CHECK (price_xaf_year >= 0),
  -- {"volunteers": 30 | null, "admins": 2 | null}; null = unlimited
  limits JSONB NOT NULL DEFAULT '{}'::jsonb,
  -- ["rotation","events","leader_development","monthly_reports",
  --  "childrens_ministry","whatsapp","branches"]
  features JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_active BOOLEAN NOT NULL DEFAULT true,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.plans (code, name, name_fr, description, description_fr,
  price_usd_month, price_usd_year, price_xaf_month, price_xaf_year, limits, features, sort_order)
VALUES
  ('free', 'Free', 'Gratuit',
   'Get started: Sunday rotation and events for a small team.',
   'Pour démarrer : rotation du dimanche et événements pour une petite équipe.',
   0, 0, 0, 0,
   '{"volunteers": 30, "admins": 2}',
   '["rotation","events"]', 1),
  ('standard', 'Standard', 'Standard',
   'For a growing church: leader development, lessons, monthly reports and children''s ministry.',
   'Pour une église qui grandit : développement des leaders, leçons, rapports mensuels et ministère des enfants.',
   9, 90, 5000, 50000,
   '{"volunteers": null, "admins": 10}',
   '["rotation","events","leader_development","monthly_reports","childrens_ministry"]', 2),
  ('pro', 'Pro', 'Pro',
   'Everything, plus WhatsApp notifications and branches & zones for ministry networks.',
   'Tout, plus les notifications WhatsApp et les branches et zones pour les réseaux de ministères.',
   19, 190, 11000, 110000,
   '{"volunteers": null, "admins": null}',
   '["rotation","events","leader_development","monthly_reports","childrens_ministry","whatsapp","branches"]', 3)
ON CONFLICT (code) DO NOTHING;

-- ───────────────────────── subscriptions ─────────────────────────
CREATE TABLE IF NOT EXISTS public.subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  church_id UUID NOT NULL UNIQUE REFERENCES public.churches(id) ON DELETE CASCADE,
  plan_code TEXT NOT NULL DEFAULT 'free' REFERENCES public.plans(code),
  cycle TEXT NOT NULL DEFAULT 'month' CHECK (cycle IN ('month', 'year')),
  status TEXT NOT NULL DEFAULT 'free'
    CHECK (status IN ('active', 'past_due', 'canceled', 'complimentary', 'free')),
  provider TEXT NOT NULL DEFAULT 'none' CHECK (provider IN ('stripe', 'pawapay', 'none')),
  current_period_end TIMESTAMPTZ,
  past_due_since TIMESTAMPTZ,
  stripe_customer_id TEXT UNIQUE,
  stripe_subscription_id TEXT UNIQUE,
  -- Renewal reminders (MoMo is not auto-recurring): the period_end each
  -- reminder was last sent for, so the daily job never sends twice.
  reminder_7d_for TIMESTAMPTZ,
  reminder_1d_for TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ───────────────────────── payments ─────────────────────────
CREATE TABLE IF NOT EXISTS public.payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  church_id UUID NOT NULL REFERENCES public.churches(id) ON DELETE CASCADE,
  provider TEXT NOT NULL CHECK (provider IN ('stripe', 'pawapay')),
  -- Stripe invoice id / pawaPay depositId. Unique: webhooks and polling are
  -- idempotent on it.
  provider_ref TEXT NOT NULL,
  amount NUMERIC(12,2) NOT NULL,
  currency TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'failed')),
  plan_code TEXT NOT NULL REFERENCES public.plans(code),
  cycle TEXT NOT NULL CHECK (cycle IN ('month', 'year')),
  period_start TIMESTAMPTZ,
  period_end TIMESTAMPTZ,
  failure_reason TEXT,
  raw JSONB,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (provider, provider_ref)
);
CREATE INDEX IF NOT EXISTS payments_church_idx ON public.payments (church_id, created_at DESC);
CREATE INDEX IF NOT EXISTS payments_created_idx ON public.payments (created_at DESC);

-- ───────────────────────── RLS ─────────────────────────
ALTER TABLE public.plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;

REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.plans, public.subscriptions, public.payments FROM anon, authenticated;

DROP POLICY IF EXISTS plans_read ON public.plans;
CREATE POLICY plans_read ON public.plans FOR SELECT TO anon, authenticated USING (is_active);

DROP POLICY IF EXISTS subscriptions_admin_read ON public.subscriptions;
CREATE POLICY subscriptions_admin_read ON public.subscriptions FOR SELECT TO authenticated
  USING (church_id = get_my_church_id() AND has_admin_rights());

DROP POLICY IF EXISTS payments_admin_read ON public.payments;
CREATE POLICY payments_admin_read ON public.payments FOR SELECT TO authenticated
  USING (church_id = get_my_church_id() AND has_admin_rights());

-- ───────────────────────── backfill + new churches ─────────────────────────
-- Every existing church starts on Free; FIRE CHURCH is complimentary Pro
-- forever (no end date).
INSERT INTO public.subscriptions (church_id, plan_code, status, provider)
SELECT c.id, 'free', 'free', 'none' FROM public.churches c
ON CONFLICT (church_id) DO NOTHING;

UPDATE public.subscriptions s
   SET plan_code = 'pro', status = 'complimentary', provider = 'none',
       current_period_end = NULL, updated_at = NOW()
  FROM public.churches c
 WHERE c.id = s.church_id AND c.name = 'FIRE CHURCH';

-- New churches: 14-day Pro trial (status active, provider none). When it
-- ends they fall back to Free with no grace period (see entitlements.ts).
CREATE OR REPLACE FUNCTION public.churches_create_subscription()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  INSERT INTO subscriptions (church_id, plan_code, cycle, status, provider, current_period_end)
  VALUES (NEW.id, 'pro', 'month', 'active', 'none', NOW() + INTERVAL '14 days')
  ON CONFLICT (church_id) DO NOTHING;
  RETURN NEW;
END
$$;
REVOKE ALL ON FUNCTION public.churches_create_subscription() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS churches_create_subscription ON public.churches;
CREATE TRIGGER churches_create_subscription
  AFTER INSERT ON public.churches
  FOR EACH ROW EXECUTE FUNCTION public.churches_create_subscription();

-- ───────────────────────── platform read model ─────────────────────────
-- Tenant summaries gain the billing columns. Return type changes, so drop
-- and recreate (service role only, as before).
DROP FUNCTION IF EXISTS public.platform_tenant_summaries();
CREATE FUNCTION public.platform_tenant_summaries()
RETURNS TABLE (
  id UUID, name TEXT, organization_type TEXT, country TEXT, city TEXT, created_at TIMESTAMPTZ,
  status TEXT, suspended_at TIMESTAMPTZ, suspended_reason TEXT, owner_user_id UUID, owner_email TEXT,
  users_count INT, volunteers_count INT, whatsapp_enabled BOOLEAN, whatsapp_configured BOOLEAN,
  last_activity TIMESTAMPTZ,
  plan_code TEXT, sub_status TEXT, sub_cycle TEXT, sub_provider TEXT, period_end TIMESTAMPTZ
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
AS $$
  SELECT
    c.id, c.name, c.organization_type::text, c.country, c.city, c.created_at,
    c.status, c.suspended_at, c.suspended_reason,
    o.id AS owner_user_id,
    COALESCE(oa.email, o.email) AS owner_email,
    (SELECT count(*)::int FROM users u WHERE u.church_id = c.id) AS users_count,
    (SELECT count(*)::int FROM volunteers v WHERE v.church_id = c.id) AS volunteers_count,
    COALESCE(w.is_enabled, false) AS whatsapp_enabled,
    (w.church_id IS NOT NULL
      AND w.wamatas_access_token IS NOT NULL AND w.wamatas_access_token <> ''
      AND w.wamatas_instance_id IS NOT NULL AND w.wamatas_instance_id <> '') AS whatsapp_configured,
    GREATEST(
      c.updated_at,
      (SELECT max(au.last_sign_in_at) FROM users u JOIN auth.users au ON au.id = u.id WHERE u.church_id = c.id),
      (SELECT max(l.created_at) FROM audit_log l WHERE l.church_id = c.id)
    ) AS last_activity,
    s.plan_code, s.status, s.cycle, s.provider, s.current_period_end
  FROM churches c
  LEFT JOIN LATERAL (
    SELECT u.id, u.email FROM users u WHERE u.church_id = c.id AND u.role = 'owner'
     ORDER BY u.created_at LIMIT 1
  ) o ON true
  LEFT JOIN auth.users oa ON oa.id = o.id
  LEFT JOIN church_whatsapp_config w ON w.church_id = c.id
  LEFT JOIN subscriptions s ON s.church_id = c.id;
$$;
REVOKE ALL ON FUNCTION public.platform_tenant_summaries() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.platform_tenant_summaries() TO service_role;
