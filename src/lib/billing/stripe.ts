import 'server-only';

import Stripe from 'stripe';
import { createAdminClient } from '@/lib/supabase/admin';
import { loadPlans } from './entitlements';
import { getSub, patchSub, upsertPayment } from './store';
import type { Cycle, PlanCode, SubStatus } from './plans';

// Stripe: card payments in USD, auto-recurring subscriptions.
//
// Prices are not created by hand in the Stripe dashboard. Each (plan, cycle,
// amount) gets a Price with a lookup_key, created on first use from the plans
// table; editing a price in /platform simply produces a new lookup_key.

export function stripeConfigured(): boolean {
  return !!process.env.STRIPE_SECRET_KEY;
}

let client: Stripe | null = null;
export function getStripe(): Stripe {
  if (!process.env.STRIPE_SECRET_KEY) throw new Error('stripe_not_configured');
  client ??= new Stripe(process.env.STRIPE_SECRET_KEY, { appInfo: { name: 'LeaderSmart' } });
  return client;
}

export function appBaseUrl(): string {
  const raw =
    process.env.NEXT_PUBLIC_APP_URL ||
    process.env.NEXT_PUBLIC_SITE_URL ||
    process.env.NEXT_PUBLIC_VERCEL_URL ||
    'https://leadersmart.app';
  return (raw.startsWith('http') ? raw : `https://${raw}`).replace(/\/$/, '');
}

/** The Price for a plan/cycle at today's USD amount, created if missing. */
export async function priceFor(planCode: PlanCode, cycle: Cycle): Promise<string> {
  const stripe = getStripe();
  const plan = (await loadPlans()).find((p) => p.code === planCode);
  if (!plan || plan.code === 'free') throw new Error('invalid_plan');
  const usd = cycle === 'month' ? plan.price_usd_month : plan.price_usd_year;
  const cents = Math.round(usd * 100);
  if (cents <= 0) throw new Error('invalid_plan');
  const lookupKey = `ls_${plan.code}_${cycle}_usd_${cents}`;

  const found = await stripe.prices.list({ lookup_keys: [lookupKey], active: true, limit: 1 });
  if (found.data[0]) return found.data[0].id;

  const price = await stripe.prices.create({
    currency: 'usd',
    unit_amount: cents,
    recurring: { interval: cycle },
    lookup_key: lookupKey,
    product_data: { name: `LeaderSmart ${plan.name}` },
    metadata: { plan_code: plan.code, cycle },
  });
  return price.id;
}

/** Customer for a church, created once and remembered on the subscription row. */
export async function customerFor(churchId: string, email: string | null, churchName: string): Promise<string> {
  const sub = await getSub(churchId);
  if (sub?.stripe_customer_id) return sub.stripe_customer_id;
  const customer = await getStripe().customers.create({
    email: email ?? undefined,
    name: churchName,
    metadata: { church_id: churchId },
  });
  await patchSub(churchId, { stripe_customer_id: customer.id }, { force: true });
  return customer.id;
}

// ───────────────────────── webhook sync ─────────────────────────

type AnySub = Stripe.Subscription & { current_period_end?: number };

function periodEndOf(s: AnySub): string | null {
  const item = s.items?.data?.[0] as (Stripe.SubscriptionItem & { current_period_end?: number }) | undefined;
  const ts = item?.current_period_end ?? s.current_period_end ?? null;
  return ts ? new Date(ts * 1000).toISOString() : null;
}

function mapStatus(s: Stripe.Subscription.Status): SubStatus {
  switch (s) {
    case 'active':
    case 'trialing':
      return 'active';
    case 'past_due':
    case 'unpaid':
    case 'incomplete':
      return 'past_due';
    default:
      return 'canceled';
  }
}

async function churchForCustomer(customerId: string | null | undefined): Promise<string | null> {
  if (!customerId) return null;
  const admin = createAdminClient();
  const { data } = await admin
    .from('subscriptions')
    .select('church_id')
    .eq('stripe_customer_id', customerId)
    .maybeSingle();
  return (data?.church_id as string | undefined) ?? null;
}

function idOf(v: string | { id: string } | null | undefined): string | null {
  if (!v) return null;
  return typeof v === 'string' ? v : v.id;
}

/** Mirror a Stripe subscription onto our row. */
export async function syncStripeSubscription(s: AnySub): Promise<void> {
  const customerId = idOf(s.customer as string | Stripe.Customer);
  const churchId = (s.metadata?.church_id as string | undefined) ?? (await churchForCustomer(customerId));
  if (!churchId) {
    console.warn('[stripe] subscription without a church', s.id);
    return;
  }
  const status = mapStatus(s.status);
  const current = await getSub(churchId);
  const planCode = (s.metadata?.plan_code as PlanCode | undefined) ?? current?.plan_code ?? 'standard';
  const cycle = (s.metadata?.cycle as Cycle | undefined) ?? current?.cycle ?? 'month';

  await patchSub(churchId, {
    plan_code: planCode,
    cycle,
    status,
    provider: 'stripe',
    current_period_end: periodEndOf(s),
    stripe_customer_id: customerId,
    stripe_subscription_id: s.id,
    past_due_since:
      status === 'past_due' ? (current?.past_due_since ?? new Date().toISOString()) : null,
  });
}

function invoiceSubscriptionId(inv: Stripe.Invoice): string | null {
  const legacy = (inv as unknown as { subscription?: string | { id: string } }).subscription;
  const fromParent = inv.parent?.subscription_details?.subscription;
  return idOf((fromParent ?? legacy) as string | { id: string } | null);
}

export async function recordInvoice(inv: Stripe.Invoice, paid: boolean): Promise<void> {
  const subId = invoiceSubscriptionId(inv);
  const stripe = getStripe();
  const sub = subId ? ((await stripe.subscriptions.retrieve(subId)) as AnySub) : null;
  const churchId =
    (sub?.metadata?.church_id as string | undefined) ??
    (await churchForCustomer(idOf(inv.customer as string | Stripe.Customer)));
  if (!churchId) {
    console.warn('[stripe] invoice without a church', inv.id);
    return;
  }
  const amountCents = paid ? inv.amount_paid : inv.amount_due;
  // $0 invoices (trial starts) are not payments.
  if (amountCents > 0 && inv.id) {
    const line = inv.lines?.data?.[0];
    await upsertPayment({
      church_id: churchId,
      provider: 'stripe',
      provider_ref: inv.id,
      amount: amountCents / 100,
      currency: (inv.currency ?? 'usd').toUpperCase(),
      status: paid ? 'paid' : 'failed',
      plan_code: ((sub?.metadata?.plan_code as PlanCode | undefined) ?? 'standard'),
      cycle: ((sub?.metadata?.cycle as Cycle | undefined) ?? 'month'),
      period_start: line?.period?.start ? new Date(line.period.start * 1000).toISOString() : null,
      period_end: line?.period?.end ? new Date(line.period.end * 1000).toISOString() : null,
      failure_reason: paid ? null : (inv.last_finalization_error?.message ?? 'payment_failed'),
      raw: { id: inv.id, number: inv.number, hosted_invoice_url: inv.hosted_invoice_url, status: inv.status },
    });
  }
  if (sub) {
    await syncStripeSubscription(sub);
    if (!paid) {
      // Stripe may still report "active" for a moment after the first failed
      // attempt; a failed invoice means past_due for us either way.
      const current = await getSub(churchId);
      if (current && current.status !== 'complimentary') {
        await patchSub(churchId, {
          status: 'past_due',
          past_due_since: current.past_due_since ?? new Date().toISOString(),
        });
      }
    }
  }
}

export async function handleStripeEvent(event: Stripe.Event): Promise<void> {
  const stripe = getStripe();
  switch (event.type) {
    case 'checkout.session.completed': {
      const session = event.data.object as Stripe.Checkout.Session;
      const subId = idOf(session.subscription as string | Stripe.Subscription);
      if (subId) await syncStripeSubscription((await stripe.subscriptions.retrieve(subId)) as AnySub);
      return;
    }
    case 'invoice.paid':
      await recordInvoice(event.data.object as Stripe.Invoice, true);
      return;
    case 'invoice.payment_failed':
      await recordInvoice(event.data.object as Stripe.Invoice, false);
      return;
    case 'customer.subscription.updated':
    case 'customer.subscription.deleted':
      await syncStripeSubscription(event.data.object as AnySub);
      return;
    default:
      return;
  }
}
