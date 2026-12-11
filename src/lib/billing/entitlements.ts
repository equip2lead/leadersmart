import 'server-only';

import { cache } from 'react';
import { createAdminClient, hasAdminKey } from '@/lib/supabase/admin';
import {
  effectivePlan,
  normalisePlan,
  type Entitlements,
  type Feature,
  type Limits,
  type Plan,
  type Subscription,
} from './plans';

// Server-side entitlements: the single place the app asks "may this church
// use X?". Read with the service role (the subscription table is readable by
// tenant admins only, but every member's pages need the answer).
//
// Cached per request (React cache), so a page plus its layout and sidebar
// cost one lookup.

const FREE_FALLBACK: Plan = {
  code: 'free',
  name: 'Free',
  name_fr: 'Gratuit',
  description: '',
  description_fr: '',
  price_usd_month: 0,
  price_usd_year: 0,
  price_xaf_month: 0,
  price_xaf_year: 0,
  limits: { volunteers: 30, admins: 2 },
  features: ['rotation', 'events'],
  is_active: true,
  sort_order: 1,
};

export const loadPlans = cache(async (opts: { includeInactive?: boolean } = {}): Promise<Plan[]> => {
  if (!hasAdminKey()) return [FREE_FALLBACK];
  const admin = createAdminClient();
  let q = admin.from('plans').select('*').order('sort_order');
  if (!opts.includeInactive) q = q.eq('is_active', true);
  const { data } = await q;
  return (data ?? []).map((r) => normalisePlan(r as Record<string, unknown>));
});

export const loadSubscription = cache(async (churchId: string): Promise<Subscription | null> => {
  if (!hasAdminKey()) return null;
  const admin = createAdminClient();
  const { data } = await admin
    .from('subscriptions')
    .select('church_id, plan_code, cycle, status, provider, current_period_end, past_due_since, stripe_customer_id, stripe_subscription_id')
    .eq('church_id', churchId)
    .maybeSingle();
  return (data as Subscription | null) ?? null;
});

export const getEntitlements = cache(async (churchId: string): Promise<Entitlements> => {
  const [sub, plans] = await Promise.all([loadSubscription(churchId), loadPlans({ includeInactive: true })]);
  const eff = effectivePlan(sub);
  const plan = plans.find((p) => p.code === eff.planCode) ?? plans.find((p) => p.code === 'free') ?? FREE_FALLBACK;
  return {
    planCode: plan.code,
    features: plan.features,
    limits: plan.limits,
    status: sub?.status ?? 'free',
    inGrace: eff.inGrace,
    graceEndsAt: eff.graceEndsAt,
    isTrial: eff.isTrial,
    periodEnd: sub?.current_period_end ?? null,
  };
});

export async function canAccess(churchId: string, feature: Feature): Promise<boolean> {
  return (await getEntitlements(churchId)).features.includes(feature);
}

export async function getLimits(churchId: string): Promise<Limits> {
  return (await getEntitlements(churchId)).limits;
}

/** Roles that count toward the plan's admin limit. */
export const ADMIN_LIMIT_ROLES = ['owner', 'admin_pastor', 'senior_pastor', 'admin'] as const;

export async function countAdmins(churchId: string): Promise<number> {
  const admin = createAdminClient();
  const { count } = await admin
    .from('users')
    .select('id', { count: 'exact', head: true })
    .eq('church_id', churchId)
    .eq('is_active', true)
    .in('role', ADMIN_LIMIT_ROLES as unknown as string[]);
  return count ?? 0;
}

export async function countVolunteers(churchId: string): Promise<number> {
  const admin = createAdminClient();
  const { count } = await admin
    .from('volunteers')
    .select('id', { count: 'exact', head: true })
    .eq('church_id', churchId);
  return count ?? 0;
}

/** True if adding `adding` more would stay within the limit. */
export async function withinLimit(
  churchId: string,
  kind: keyof Limits,
  adding = 1,
): Promise<boolean> {
  const limit = (await getLimits(churchId))[kind];
  if (limit === null) return true;
  const current = kind === 'admins' ? await countAdmins(churchId) : await countVolunteers(churchId);
  return current + adding <= limit;
}
