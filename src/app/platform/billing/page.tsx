import Link from 'next/link';
import { requirePlatformAdmin } from '@/lib/platform/guard';
import { platformLang } from '@/lib/platform/queries';
import { createAdminClient } from '@/lib/supabase/admin';
import { pdate, pfill, pt } from '@/lib/platform/i18n';
import { loadPlans } from '@/lib/billing/entitlements';
import { effectivePlan, formatMoney, type Subscription } from '@/lib/billing/plans';
import { cn } from '@/lib/cn';
import { Kpi, PHeading, Section, Table, td } from '../_components/ui';

export const dynamic = 'force-dynamic';

type PaymentRow = {
  id: string;
  church_id: string;
  provider: string;
  provider_ref: string;
  amount: number;
  currency: string;
  status: string;
  plan_code: string;
  cycle: string;
  failure_reason: string | null;
  created_at: string;
};

// Revenue view. MRR counts subscriptions that are paid by a provider and still
// entitled right now (including the grace window): monthly price, or yearly /
// 12. Card revenue is in USD and Mobile Money in XAF, reported separately —
// no FX conversion is invented here.
export default async function PlatformBillingPage() {
  const me = await requirePlatformAdmin('support');
  const admin = createAdminClient();
  const [lang, plans, subsRes, paymentsRes, failedRes, churchesRes] = await Promise.all([
    platformLang(me),
    loadPlans({ includeInactive: true }),
    admin
      .from('subscriptions')
      .select('church_id, plan_code, cycle, status, provider, current_period_end, past_due_since, stripe_customer_id, stripe_subscription_id'),
    admin.from('payments').select('*').order('created_at', { ascending: false }).limit(50),
    admin.from('payments').select('*').eq('status', 'failed').order('created_at', { ascending: false }).limit(20),
    admin.from('churches').select('id, name'),
  ]);

  const names = new Map((churchesRes.data ?? []).map((c) => [c.id as string, c.name as string]));
  const subs = (subsRes.data ?? []) as Subscription[];
  let mrrUsd = 0;
  let mrrXaf = 0;
  let paidChurches = 0;
  const byStatus: Record<string, number> = {};
  for (const s of subs) {
    byStatus[s.status] = (byStatus[s.status] ?? 0) + 1;
    if (s.provider === 'none') continue;
    const eff = effectivePlan(s);
    if (eff.planCode === 'free') continue;
    const plan = plans.find((p) => p.code === s.plan_code);
    if (!plan) continue;
    paidChurches += 1;
    if (s.provider === 'stripe') mrrUsd += s.cycle === 'year' ? plan.price_usd_year / 12 : plan.price_usd_month;
    else mrrXaf += s.cycle === 'year' ? plan.price_xaf_year / 12 : plan.price_xaf_month;
  }

  const payments = (paymentsRes.data ?? []) as PaymentRow[];
  const failed = (failedRes.data ?? []) as PaymentRow[];

  const rows = (list: PaymentRow[]) =>
    list.map((p) => (
      <tr key={p.id}>
        <td className={td}>{pdate(p.created_at, lang, true)}</td>
        <td className={td}>
          <Link href={`/platform/tenants/${p.church_id}`} className="text-indigo-royal-700 hover:underline">
            {names.get(p.church_id) ?? p.church_id}
          </Link>
        </td>
        <td className={td}>
          {p.plan_code.toUpperCase()} · {pt(`billing.cycle.${p.cycle}`, lang)}
        </td>
        <td className={td}>{pt(`billing.provider.${p.provider}`, lang)}</td>
        <td className={`${td} text-right`}>{formatMoney(Number(p.amount), p.currency, lang)}</td>
        <td className={td}>
          <span
            className={cn(
              'rounded-full px-2 py-0.5 text-xs font-semibold',
              p.status === 'paid' && 'bg-emerald-50 text-emerald-700',
              p.status === 'failed' && 'bg-red-50 text-red-700',
              p.status === 'pending' && 'bg-gray-100 text-body',
            )}
          >
            {pt(`billing.payment.${p.status}`, lang)}
          </span>
          {p.failure_reason && <span className="ml-2 font-mono text-[10px] text-muted">{p.failure_reason}</span>}
        </td>
      </tr>
    ));

  const head = [
    pt('billing.col.date', lang),
    pt('billing.col.tenant', lang),
    pt('billing.col.plan', lang),
    pt('billing.col.provider', lang),
    pt('billing.col.amount', lang),
    pt('billing.col.status', lang),
  ];

  return (
    <div>
      <PHeading title={pt('billing.title', lang)} subtitle={pt('billing.subtitle', lang)} />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi label={pt('billing.mrr_usd', lang)} value={formatMoney(Math.round(mrrUsd * 100) / 100, 'USD', lang)} lines={[pt('billing.mrr_usd_note', lang)]} />
        <Kpi label={pt('billing.mrr_xaf', lang)} value={formatMoney(mrrXaf, 'XAF', lang)} lines={[pt('billing.mrr_xaf_note', lang)]} />
        <Kpi label={pt('billing.paid_churches', lang)} value={paidChurches} />
        <Kpi
          label={pt('billing.by_status', lang)}
          value={subs.length}
          lines={Object.entries(byStatus).map(([k, n]) => pfill('billing.status_count', lang, { status: pt(`billing.status.${k}`, lang), n }))}
        />
      </div>

      <Section title={pt('billing.failed', lang)} className="mt-6">
        {failed.length === 0 ? (
          <p className="text-sm text-muted">{pt('billing.no_failed', lang)}</p>
        ) : (
          <Table lang={lang} empty={false} head={head}>
            {rows(failed)}
          </Table>
        )}
      </Section>

      <h2 className="mb-3 mt-8 text-sm font-semibold text-ink">{pt('billing.payments', lang)}</h2>
      <Table lang={lang} empty={payments.length === 0} head={head}>
        {rows(payments)}
      </Table>
    </div>
  );
}
