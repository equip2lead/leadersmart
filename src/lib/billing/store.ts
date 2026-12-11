import 'server-only';

import { createAdminClient } from '@/lib/supabase/admin';
import type { Cycle, PlanCode, Provider, SubStatus, Subscription } from './plans';

// All subscription/payment writes go through here (service role). Callers are
// webhooks, checkout actions and /platform — never a tenant session.

export type SubPatch = Partial<{
  plan_code: PlanCode;
  cycle: Cycle;
  status: SubStatus;
  provider: Provider;
  current_period_end: string | null;
  past_due_since: string | null;
  stripe_customer_id: string | null;
  stripe_subscription_id: string | null;
  reminder_7d_for: string | null;
  reminder_1d_for: string | null;
}>;

export async function getSub(churchId: string): Promise<Subscription | null> {
  const admin = createAdminClient();
  const { data } = await admin
    .from('subscriptions')
    .select('church_id, plan_code, cycle, status, provider, current_period_end, past_due_since, stripe_customer_id, stripe_subscription_id')
    .eq('church_id', churchId)
    .maybeSingle();
  return (data as Subscription | null) ?? null;
}

/** Upsert by church. Complimentary rows are protected unless `force`. */
export async function patchSub(churchId: string, patch: SubPatch, opts: { force?: boolean } = {}): Promise<void> {
  const admin = createAdminClient();
  const current = await getSub(churchId);
  if (current?.status === 'complimentary' && !opts.force) return;
  const row = { church_id: churchId, ...patch, updated_at: new Date().toISOString() };
  const { error } = current
    ? await admin.from('subscriptions').update(row).eq('church_id', churchId)
    : await admin.from('subscriptions').insert(row);
  if (error) throw new Error(`subscriptions: ${error.message}`);
}

export function addCycle(from: Date, cycle: Cycle): Date {
  const d = new Date(from);
  if (cycle === 'year') d.setUTCFullYear(d.getUTCFullYear() + 1);
  else d.setUTCMonth(d.getUTCMonth() + 1);
  return d;
}

export type PaymentUpsert = {
  church_id: string;
  provider: 'stripe' | 'pawapay';
  provider_ref: string;
  amount: number;
  currency: string;
  status: 'pending' | 'paid' | 'failed';
  plan_code: PlanCode;
  cycle: Cycle;
  period_start?: string | null;
  period_end?: string | null;
  failure_reason?: string | null;
  raw?: unknown;
  created_by?: string | null;
};

/** Idempotent on (provider, provider_ref). A paid row is never downgraded. */
export async function upsertPayment(p: PaymentUpsert): Promise<void> {
  const admin = createAdminClient();
  const { data: existing } = await admin
    .from('payments')
    .select('id, status')
    .eq('provider', p.provider)
    .eq('provider_ref', p.provider_ref)
    .maybeSingle();
  if (existing?.status === 'paid' && p.status !== 'paid') return;
  const row = { ...p, updated_at: new Date().toISOString() };
  const { error } = existing
    ? await admin.from('payments').update(row).eq('id', existing.id)
    : await admin.from('payments').insert(row);
  if (error) throw new Error(`payments: ${error.message}`);
}
