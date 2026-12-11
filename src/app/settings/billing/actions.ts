'use server';

import { randomUUID } from 'node:crypto';
import { requireRole } from '@/lib/auth';
import { REVIEW_ROLES } from '@/lib/roles';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';
import { loadPlans } from '@/lib/billing/entitlements';
import { getSub } from '@/lib/billing/store';
import { appBaseUrl, customerFor, getStripe, priceFor, stripeConfigured } from '@/lib/billing/stripe';
import {
  MOMO_OPERATORS,
  finalizeDeposit,
  initiateDeposit,
  normalisePhone,
  pawapayConfigured,
  type DepositState,
  type MomoProvider,
} from '@/lib/billing/pawapay';
import type { Cycle, PlanCode } from '@/lib/billing/plans';

// Billing actions for a church's owner or admin pastor (REVIEW_ROLES, which
// matches has_admin_rights() in the RLS policies on subscriptions/payments).

type Fail = { ok: false; error: string };

function isPaidPlan(v: unknown): v is Exclude<PlanCode, 'free'> {
  return v === 'standard' || v === 'pro';
}
function isCycle(v: unknown): v is Cycle {
  return v === 'month' || v === 'year';
}

async function guard() {
  const me = await requireRole(REVIEW_ROLES);
  const sub = await getSub(me.church.id);
  if (sub?.status === 'complimentary') return { me: null, sub, error: 'complimentary' as const };
  return { me, sub, error: null };
}

/** Card: Stripe Checkout (new subscription) or a plan switch on the existing one. */
export async function startCardCheckout(planCode: string, cycle: string): Promise<{ ok: true; url: string } | Fail> {
  const { me, sub, error } = await guard();
  if (!me) return { ok: false, error: error ?? 'not_allowed' };
  if (!stripeConfigured()) return { ok: false, error: 'card_unavailable' };
  if (!isPaidPlan(planCode) || !isCycle(cycle)) return { ok: false, error: 'invalid_plan' };

  try {
    const stripe = getStripe();
    const price = await priceFor(planCode, cycle);
    const base = appBaseUrl();
    const meta = { church_id: me.church.id, plan_code: planCode, cycle };

    // Already paying by card: change the plan on that subscription (prorated)
    // instead of opening a second one.
    if (sub?.provider === 'stripe' && sub.stripe_subscription_id && sub.status !== 'canceled') {
      const current = await stripe.subscriptions.retrieve(sub.stripe_subscription_id);
      if (current.status !== 'canceled' && current.status !== 'incomplete_expired') {
        const item = current.items.data[0];
        await stripe.subscriptions.update(current.id, {
          items: [{ id: item.id, price }],
          proration_behavior: 'create_prorations',
          cancel_at_period_end: false,
          metadata: meta,
        });
        return { ok: true, url: `${base}/settings/billing?checkout=updated` };
      }
    }

    const customer = await customerFor(me.church.id, me.authEmail, me.church.name);
    // Switching from a still-running Mobile Money period: start billing the
    // card when that period ends, not today.
    const end = sub?.current_period_end ? Date.parse(sub.current_period_end) : 0;
    const trialEnd =
      sub?.provider === 'pawapay' && sub.status === 'active' && end > Date.now() + 48 * 3600_000
        ? Math.floor(end / 1000)
        : undefined;

    const session = await stripe.checkout.sessions.create({
      mode: 'subscription',
      customer,
      line_items: [{ price, quantity: 1 }],
      client_reference_id: me.church.id,
      metadata: meta,
      subscription_data: { metadata: meta, ...(trialEnd ? { trial_end: trialEnd } : {}) },
      allow_promotion_codes: true,
      locale: me.user.preferred_language === 'fr' ? 'fr' : 'en',
      success_url: `${base}/settings/billing?checkout=success`,
      cancel_url: `${base}/settings/billing?checkout=cancel`,
    });
    if (!session.url) return { ok: false, error: 'stripe_error' };
    return { ok: true, url: session.url };
  } catch (e) {
    console.error('[billing] checkout failed', e);
    return { ok: false, error: 'stripe_error' };
  }
}

/** Card: Stripe Customer Portal (update card, invoices, cancel). */
export async function openCardPortal(): Promise<{ ok: true; url: string } | Fail> {
  const { me, sub, error } = await guard();
  if (!me) return { ok: false, error: error ?? 'not_allowed' };
  if (!stripeConfigured() || !sub?.stripe_customer_id) return { ok: false, error: 'card_unavailable' };
  try {
    const portal = await getStripe().billingPortal.sessions.create({
      customer: sub.stripe_customer_id,
      return_url: `${appBaseUrl()}/settings/billing`,
      locale: me.user.preferred_language === 'fr' ? 'fr' : 'en',
    });
    return { ok: true, url: portal.url };
  } catch (e) {
    console.error('[billing] portal failed', e);
    return { ok: false, error: 'stripe_error' };
  }
}

/** Mobile Money: one-off deposit for one period. */
export async function startMobileMoney(input: {
  planCode: string;
  cycle: string;
  provider: string;
  phone: string;
}): Promise<{ ok: true; depositId: string } | Fail> {
  const { me, sub, error } = await guard();
  if (!me) return { ok: false, error: error ?? 'not_allowed' };
  if (!pawapayConfigured()) return { ok: false, error: 'momo_unavailable' };
  if (!isPaidPlan(input.planCode) || !isCycle(input.cycle)) return { ok: false, error: 'invalid_plan' };
  if (!MOMO_OPERATORS.some((o) => o.provider === input.provider)) return { ok: false, error: 'invalid_operator' };
  const provider = input.provider as MomoProvider;
  const phone = normalisePhone(String(input.phone ?? ''), provider);
  if (!phone) return { ok: false, error: 'invalid_phone' };
  // A live card subscription would double-charge. Cancel it in the portal first.
  if (sub?.provider === 'stripe' && (sub.status === 'active' || sub.status === 'past_due')) {
    return { ok: false, error: 'card_active' };
  }

  const plan = (await loadPlans()).find((p) => p.code === input.planCode);
  const amount = plan ? (input.cycle === 'month' ? plan.price_xaf_month : plan.price_xaf_year) : 0;
  if (!plan || amount <= 0) return { ok: false, error: 'invalid_plan' };

  const depositId = randomUUID();
  const admin = createAdminClient();
  // Stored BEFORE calling pawaPay (their guidance), so a lost response can
  // still be reconciled by depositId.
  const { error: insErr } = await admin.from('payments').insert({
    church_id: me.church.id,
    provider: 'pawapay',
    provider_ref: depositId,
    amount,
    currency: 'XAF',
    status: 'pending',
    plan_code: plan.code,
    cycle: input.cycle,
    raw: { provider, phone_last4: phone.slice(-4) },
    created_by: me.authUserId,
  });
  if (insErr) return { ok: false, error: 'server' };

  const res = await initiateDeposit({ depositId, amountXaf: amount, phone, provider });
  if (!res.ok) {
    await admin
      .from('payments')
      .update({ status: 'failed', failure_reason: res.failureCode ?? res.error })
      .eq('provider', 'pawapay')
      .eq('provider_ref', depositId);
    return { ok: false, error: res.failureCode ? `momo_${res.failureCode}` : 'momo_rejected' };
  }
  return { ok: true, depositId };
}

/** Polled by the page while the payer approves on their phone. */
export async function checkMobileMoney(depositId: string): Promise<{ ok: true; state: DepositState } | Fail> {
  const me = await requireRole(REVIEW_ROLES);
  // Only this church's deposits (RLS-scoped read with the member's session).
  const supabase = await createClient();
  const { data } = await supabase
    .from('payments')
    .select('id')
    .eq('provider', 'pawapay')
    .eq('provider_ref', String(depositId))
    .eq('church_id', me.church.id)
    .maybeSingle();
  if (!data) return { ok: false, error: 'not_found' };
  return { ok: true, state: await finalizeDeposit(String(depositId)) };
}
