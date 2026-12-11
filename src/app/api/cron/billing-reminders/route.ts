import { NextResponse, type NextRequest } from 'next/server';
import { createAdminClient, hasAdminKey } from '@/lib/supabase/admin';
import { loadPlans } from '@/lib/billing/entitlements';
import { reminderEmail, sendReminder } from '@/lib/billing/emails';
import { appBaseUrl } from '@/lib/billing/stripe';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const DAY = 86_400_000;

// Daily (vercel.json). Vercel sends `Authorization: Bearer $CRON_SECRET`;
// without a configured secret the job refuses to run.
//
// Mobile Money subscriptions only: Stripe renews cards itself and sends its
// own receipts. Each reminder is recorded against the period_end it was sent
// for, so re-running the job the same day sends nothing twice.
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get('authorization') !== `Bearer ${secret}`) {
    return new NextResponse('Unauthorized', { status: 401 });
  }
  if (!hasAdminKey()) return new NextResponse('Not configured', { status: 503 });

  const admin = createAdminClient();
  const now = Date.now();
  const { data: subs } = await admin
    .from('subscriptions')
    .select('church_id, plan_code, cycle, current_period_end, reminder_7d_for, reminder_1d_for')
    .eq('provider', 'pawapay')
    .eq('status', 'active')
    .gt('current_period_end', new Date(now).toISOString())
    .lte('current_period_end', new Date(now + 8 * DAY).toISOString());

  const plans = await loadPlans({ includeInactive: true });
  const results: Array<{ church_id: string; kind: string; sent: boolean }> = [];

  for (const s of subs ?? []) {
    const end = new Date(s.current_period_end as string);
    const daysLeft = Math.ceil((end.getTime() - now) / DAY);
    const kind: 7 | 1 | null =
      daysLeft <= 1 && s.reminder_1d_for !== s.current_period_end
        ? 1
        : daysLeft <= 7 && s.reminder_7d_for !== s.current_period_end
          ? 7
          : null;
    if (!kind) continue;

    const [{ data: church }, { data: admins }] = await Promise.all([
      admin.from('churches').select('name, language, status').eq('id', s.church_id).maybeSingle(),
      admin
        .from('users')
        .select('email')
        .eq('church_id', s.church_id)
        .eq('is_active', true)
        .in('role', ['owner', 'admin_pastor']),
    ]);
    if (!church || church.status === 'suspended') continue;

    const lang = church.language === 'fr' ? 'fr' : 'en';
    const plan = plans.find((p) => p.code === s.plan_code);
    const mail = reminderEmail({
      lang,
      churchName: church.name as string,
      planName: plan ? (lang === 'fr' ? plan.name_fr : plan.name) : String(s.plan_code),
      daysLeft: kind,
      periodEnd: end,
      amountXaf: plan ? (s.cycle === 'year' ? plan.price_xaf_year : plan.price_xaf_month) : 0,
      renewUrl: `${appBaseUrl()}/settings/billing?renew=1`,
    });
    const to = (admins ?? []).map((a) => a.email as string).filter(Boolean);
    const sent = await sendReminder(to, mail);
    if (sent) {
      await admin
        .from('subscriptions')
        .update(kind === 1 ? { reminder_1d_for: s.current_period_end } : { reminder_7d_for: s.current_period_end })
        .eq('church_id', s.church_id);
    }
    results.push({ church_id: s.church_id as string, kind: `${kind}d`, sent });
  }

  return NextResponse.json({ checked: subs?.length ?? 0, results });
}
