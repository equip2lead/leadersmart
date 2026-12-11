import 'server-only';

import { createAdminClient } from '@/lib/supabase/admin';
import { addCycle, getSub, patchSub } from './store';
import type { Cycle, PlanCode } from './plans';

// pawaPay Mobile Money (one-off deposits; MoMo cannot auto-recur).
//
// Trust model: pawaPay callbacks are treated as a NOTIFICATION only. Whether
// it arrives by callback or by the browser polling, we always re-read the
// deposit from pawaPay's API with our own token and act on that answer.
// Completion is applied with a conditional update (pending → paid), so the
// period is extended exactly once per depositId no matter how many times we
// are told.

export function pawapayConfigured(): boolean {
  return !!process.env.PAWAPAY_API_TOKEN;
}

function base(): string {
  return (process.env.PAWAPAY_BASE_URL || 'https://api.sandbox.pawapay.io').replace(/\/$/, '');
}

async function call(path: string, init?: RequestInit): Promise<{ status: number; body: Record<string, unknown> | null }> {
  const res = await fetch(`${base()}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${process.env.PAWAPAY_API_TOKEN}`,
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
    cache: 'no-store',
  });
  let body: Record<string, unknown> | null = null;
  try {
    body = (await res.json()) as Record<string, unknown>;
  } catch {
    body = null;
  }
  return { status: res.status, body };
}

/** Operators we offer, all priced in XAF (the plans' MoMo currency). */
export const MOMO_OPERATORS = [
  { provider: 'MTN_MOMO_CMR', country: 'CMR', prefix: '237', label: 'MTN Mobile Money — Cameroon' },
  { provider: 'ORANGE_CMR', country: 'CMR', prefix: '237', label: 'Orange Money — Cameroon' },
  { provider: 'MTN_MOMO_COG', country: 'COG', prefix: '242', label: 'MTN Mobile Money — Congo' },
  { provider: 'AIRTEL_COG', country: 'COG', prefix: '242', label: 'Airtel Money — Congo' },
  { provider: 'AIRTEL_GAB', country: 'GAB', prefix: '241', label: 'Airtel Money — Gabon' },
] as const;
export type MomoProvider = (typeof MOMO_OPERATORS)[number]['provider'];

/** Digits only, with the operator's country code. */
export function normalisePhone(raw: string, provider: MomoProvider): string | null {
  const op = MOMO_OPERATORS.find((o) => o.provider === provider);
  if (!op) return null;
  let digits = raw.replace(/\D/g, '').replace(/^00/, '');
  if (!digits.startsWith(op.prefix)) digits = op.prefix + digits.replace(/^0+/, '');
  return /^\d{11,13}$/.test(digits) ? digits : null;
}

export type InitResult =
  | { ok: true; depositId: string }
  | { ok: false; error: string; failureCode?: string };

export async function initiateDeposit(input: {
  depositId: string;
  amountXaf: number;
  phone: string;
  provider: MomoProvider;
}): Promise<InitResult> {
  const { status, body } = await call('/v2/deposits', {
    method: 'POST',
    body: JSON.stringify({
      depositId: input.depositId,
      amount: String(Math.round(input.amountXaf)),
      currency: 'XAF',
      payer: { type: 'MMO', accountDetails: { phoneNumber: input.phone, provider: input.provider } },
      customerMessage: 'LeaderSmart',
    }),
  });
  const s = body?.status as string | undefined;
  if (s === 'ACCEPTED' || s === 'DUPLICATE_IGNORED') return { ok: true, depositId: input.depositId };
  if (s === 'REJECTED') {
    const fr = body?.failureReason as { failureCode?: string; failureMessage?: string } | undefined;
    return { ok: false, error: fr?.failureMessage ?? 'rejected', failureCode: fr?.failureCode };
  }
  // 5xx / unknown: NOT safe to assume failure (pawaPay docs). Keep pending and
  // let the status check decide.
  if (status >= 500 || !s) return { ok: true, depositId: input.depositId };
  return { ok: false, error: `http_${status}` };
}

export type DepositState = 'pending' | 'paid' | 'failed' | 'unknown';

/**
 * Re-read a deposit from pawaPay and apply it. Safe to call any number of
 * times, from the poller or the callback.
 */
export async function finalizeDeposit(depositId: string): Promise<DepositState> {
  if (!/^[0-9a-f-]{36}$/i.test(depositId)) return 'unknown';
  const admin = createAdminClient();
  const { data: payment } = await admin
    .from('payments')
    .select('id, church_id, amount, currency, status, plan_code, cycle')
    .eq('provider', 'pawapay')
    .eq('provider_ref', depositId)
    .maybeSingle();
  if (!payment) return 'unknown';
  if (payment.status !== 'pending') return payment.status as DepositState;

  const { body } = await call(`/v2/deposits/${depositId}`);
  if (body?.status !== 'FOUND') return 'pending';
  const d = (body.data ?? {}) as Record<string, unknown>;
  const st = d.status as string;

  if (st === 'FAILED') {
    const fr = d.failureReason as { failureCode?: string; failureMessage?: string } | undefined;
    await admin
      .from('payments')
      .update({
        status: 'failed',
        failure_reason: fr?.failureCode ?? fr?.failureMessage ?? 'FAILED',
        raw: d,
        updated_at: new Date().toISOString(),
      })
      .eq('id', payment.id)
      .eq('status', 'pending');
    return 'failed';
  }
  if (st !== 'COMPLETED') return 'pending';

  // Amount and currency must match what we asked for.
  if (String(d.currency) !== 'XAF' || Math.round(Number(d.amount)) !== Math.round(Number(payment.amount))) {
    console.error('[pawapay] amount/currency mismatch', depositId, d.amount, d.currency);
    await admin
      .from('payments')
      .update({ status: 'failed', failure_reason: 'amount_mismatch', raw: d })
      .eq('id', payment.id)
      .eq('status', 'pending');
    return 'failed';
  }

  // Claim the completion (pending → paid). Only one caller can win.
  const { data: claimed } = await admin
    .from('payments')
    .update({ status: 'paid', raw: d, updated_at: new Date().toISOString() })
    .eq('id', payment.id)
    .eq('status', 'pending')
    .select('id')
    .maybeSingle();
  if (!claimed) return 'paid';

  const churchId = payment.church_id as string;
  const plan = payment.plan_code as PlanCode;
  const cycle = payment.cycle as Cycle;
  const sub = await getSub(churchId);
  const now = new Date();
  const end = sub?.current_period_end ? new Date(sub.current_period_end) : null;
  // Renewing the same plan early stacks onto the remaining time; anything
  // else starts today.
  const stack =
    sub && sub.provider === 'pawapay' && sub.status === 'active' && sub.plan_code === plan && end && end > now;
  const start = stack ? end! : now;
  const periodEnd = addCycle(start, cycle);

  await patchSub(churchId, {
    plan_code: plan,
    cycle,
    status: 'active',
    provider: 'pawapay',
    current_period_end: periodEnd.toISOString(),
    past_due_since: null,
    reminder_7d_for: null,
    reminder_1d_for: null,
  });
  await admin
    .from('payments')
    .update({ period_start: start.toISOString(), period_end: periodEnd.toISOString() })
    .eq('id', payment.id);
  return 'paid';
}
