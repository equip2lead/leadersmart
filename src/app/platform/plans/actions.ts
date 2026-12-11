'use server';

import { revalidatePath } from 'next/cache';
import { createAdminClient } from '@/lib/supabase/admin';
import { logPlatformAction } from '@/lib/platform/audit';
import { PlatformActionError, runPlatformAction, type PlatformActionResult } from '@/lib/platform/action';
import { FEATURES, normalisePlan, type Feature, type PlanCode } from '@/lib/billing/plans';

// Plans editor (owner only). Price edits apply to new checkouts and renewals;
// existing Stripe subscriptions keep their price until changed (a new
// lookup_key Price is created on the next checkout).

export type PlanInput = {
  name: string;
  name_fr: string;
  description: string;
  description_fr: string;
  price_usd_month: number;
  price_usd_year: number;
  price_xaf_month: number;
  price_xaf_year: number;
  volunteers: number | null;
  admins: number | null;
  features: string[];
  is_active: boolean;
};

const money = (v: unknown, max: number) => {
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0 || n > max) throw new PlatformActionError('error.invalid_price');
  return Math.round(n * 100) / 100;
};
const limit = (v: unknown) => {
  if (v === null || v === '' || v === undefined) return null;
  const n = Math.floor(Number(v));
  if (!Number.isFinite(n) || n < 0 || n > 1_000_000) throw new PlatformActionError('error.invalid_limit');
  return n;
};
const text = (v: unknown, max: number, required: boolean) => {
  const s = String(v ?? '').trim();
  if ((required && !s) || s.length > max) throw new PlatformActionError('error.invalid_text');
  return s;
};

export async function updatePlan(code: string, input: PlanInput, reason: string): Promise<PlatformActionResult> {
  return runPlatformAction('owner', reason, async (me, why) => {
    if (code !== 'free' && code !== 'standard' && code !== 'pro') throw new PlatformActionError('error.not_found');
    const admin = createAdminClient();
    const { data: beforeRow } = await admin.from('plans').select('*').eq('code', code).maybeSingle();
    if (!beforeRow) throw new PlatformActionError('error.not_found');
    const before = normalisePlan(beforeRow as Record<string, unknown>);

    const features = (Array.isArray(input.features) ? input.features : []).filter((f): f is Feature =>
      (FEATURES as readonly string[]).includes(f),
    );
    const next = {
      name: text(input.name, 60, true),
      name_fr: text(input.name_fr, 60, true),
      description: text(input.description, 300, false),
      description_fr: text(input.description_fr, 300, false),
      price_usd_month: money(input.price_usd_month, 10_000),
      price_usd_year: money(input.price_usd_year, 100_000),
      price_xaf_month: Math.round(money(input.price_xaf_month, 10_000_000)),
      price_xaf_year: Math.round(money(input.price_xaf_year, 100_000_000)),
      limits: { volunteers: limit(input.volunteers), admins: limit(input.admins) },
      features,
      is_active: !!input.is_active,
    };
    // Free is the fallback every lapsed church lands on: it must stay free and active.
    if ((code as PlanCode) === 'free') {
      if (next.price_usd_month || next.price_usd_year || next.price_xaf_month || next.price_xaf_year) {
        throw new PlatformActionError('error.free_must_be_free');
      }
      next.is_active = true;
    } else if (next.is_active && (next.price_usd_month <= 0 || next.price_xaf_month <= 0)) {
      throw new PlatformActionError('error.invalid_price');
    }

    const { error } = await admin
      .from('plans')
      .update({ ...next, updated_at: new Date().toISOString() })
      .eq('code', code);
    if (error) throw error;

    const changed: Record<string, { from: unknown; to: unknown }> = {};
    for (const k of Object.keys(next) as Array<keyof typeof next>) {
      const a = JSON.stringify((before as unknown as Record<string, unknown>)[k]);
      const b = JSON.stringify(next[k]);
      if (a !== b) changed[k] = { from: (before as unknown as Record<string, unknown>)[k], to: next[k] };
    }
    await logPlatformAction(me, {
      action: 'plan.update',
      targetType: 'plan',
      targetId: code,
      targetLabel: next.name,
      reason: why,
      details: { changed },
    });
    revalidatePath('/platform/plans');
    revalidatePath('/settings/billing');
    return { ok: true, values: { name: next.name } };
  });
}
