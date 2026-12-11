'use server';

import { revalidatePath } from 'next/cache';
import { createAdminClient } from '@/lib/supabase/admin';
import { logPlatformAction } from '@/lib/platform/audit';
import {
  PlatformActionError,
  isUuid,
  runPlatformAction,
  type PlatformActionResult,
} from '@/lib/platform/action';
import { getSub, patchSub } from '@/lib/billing/store';
import type { PlanCode } from '@/lib/billing/plans';

// Manual billing overrides from /platform (owner only, reason required,
// audit-logged). Card subscriptions are owned by Stripe: changing their plan
// here would desync the two, so those must be changed in Stripe (or by the
// church in Settings → Billing); complimentary and extensions are allowed.

const PLANS: PlanCode[] = ['free', 'standard', 'pro'];
const DAY = 86_400_000;

async function tenantName(id: unknown): Promise<string> {
  if (!isUuid(id)) throw new PlatformActionError('error.not_found');
  const admin = createAdminClient();
  const { data } = await admin.from('churches').select('name').eq('id', id).maybeSingle();
  if (!data) throw new PlatformActionError('error.not_found');
  return data.name as string;
}

function done(id: string, name: string): PlatformActionResult {
  revalidatePath(`/platform/tenants/${id}`);
  revalidatePath('/platform/tenants');
  revalidatePath('/platform/billing');
  return { ok: true, values: { name } };
}

/** Complimentary forever on the given plan (default Pro). */
export async function setComplimentary(tenantId: string, plan: string, reason: string): Promise<PlatformActionResult> {
  return runPlatformAction('owner', reason, async (me, why) => {
    const name = await tenantName(tenantId);
    const planCode = (PLANS.includes(plan as PlanCode) ? plan : 'pro') as PlanCode;
    const before = await getSub(tenantId);
    if (before?.provider === 'stripe' && (before.status === 'active' || before.status === 'past_due')) {
      throw new PlatformActionError('error.stripe_managed');
    }
    await patchSub(
      tenantId,
      { plan_code: planCode, status: 'complimentary', provider: 'none', current_period_end: null, past_due_since: null },
      { force: true },
    );
    await logPlatformAction(me, {
      action: 'billing.set_complimentary',
      targetType: 'tenant',
      targetId: tenantId,
      targetLabel: name,
      reason: why,
      details: { before: before ? { plan: before.plan_code, status: before.status } : null, plan: planCode },
    });
    return done(tenantId, name);
  });
}

/** Set the plan. Free → status free; paid → active, keeping a future end
    date or giving one month. Not for card-managed subscriptions. */
export async function changeTenantPlan(tenantId: string, plan: string, reason: string): Promise<PlatformActionResult> {
  return runPlatformAction('owner', reason, async (me, why) => {
    const name = await tenantName(tenantId);
    if (!PLANS.includes(plan as PlanCode)) throw new PlatformActionError('error.generic');
    const planCode = plan as PlanCode;
    const before = await getSub(tenantId);
    if (before?.provider === 'stripe' && (before.status === 'active' || before.status === 'past_due')) {
      throw new PlatformActionError('error.stripe_managed');
    }
    const end = before?.current_period_end ? Date.parse(before.current_period_end) : 0;
    await patchSub(
      tenantId,
      planCode === 'free'
        ? { plan_code: 'free', status: 'free', provider: 'none', current_period_end: null, past_due_since: null }
        : {
            plan_code: planCode,
            status: 'active',
            provider: before?.provider === 'pawapay' ? 'pawapay' : 'none',
            current_period_end: new Date(end > Date.now() ? end : Date.now() + 30 * DAY).toISOString(),
            past_due_since: null,
          },
      { force: true },
    );
    await logPlatformAction(me, {
      action: 'billing.change_plan',
      targetType: 'tenant',
      targetId: tenantId,
      targetLabel: name,
      reason: why,
      details: { before: before ? { plan: before.plan_code, status: before.status } : null, plan: planCode },
    });
    return done(tenantId, name);
  });
}

/** Push the paid-until date out by N days (from today if already past). */
export async function extendTenantPeriod(tenantId: string, days: number, reason: string): Promise<PlatformActionResult> {
  return runPlatformAction('owner', reason, async (me, why) => {
    const name = await tenantName(tenantId);
    const n = Math.floor(Number(days));
    if (!Number.isFinite(n) || n < 1 || n > 730) throw new PlatformActionError('error.invalid_days');
    const before = await getSub(tenantId);
    if (!before || before.status === 'complimentary') throw new PlatformActionError('error.not_extendable');
    if (before.plan_code === 'free') throw new PlatformActionError('error.not_extendable');
    // Stripe owns card periods; a local extension would be overwritten by the next webhook.
    if (before.provider === 'stripe' && (before.status === 'active' || before.status === 'past_due')) {
      throw new PlatformActionError('error.stripe_managed');
    }
    const end = before.current_period_end ? Date.parse(before.current_period_end) : 0;
    const newEnd = new Date(Math.max(end, Date.now()) + n * DAY).toISOString();
    await patchSub(tenantId, { status: 'active', current_period_end: newEnd, past_due_since: null }, { force: true });
    await logPlatformAction(me, {
      action: 'billing.extend_period',
      targetType: 'tenant',
      targetId: tenantId,
      targetLabel: name,
      reason: why,
      details: { days: n, from: before.current_period_end, to: newEnd, provider: before.provider },
    });
    return done(tenantId, name);
  });
}
