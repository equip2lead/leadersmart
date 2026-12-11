import { requireRole } from '@/lib/auth';
import { REVIEW_ROLES } from '@/lib/roles';
import { t } from '@/lib/i18n';
import { PageHeading } from '@/components/page-heading';
import { createClient } from '@/lib/supabase/server';
import {
  countAdmins,
  countVolunteers,
  getEntitlements,
  loadPlans,
  loadSubscription,
} from '@/lib/billing/entitlements';
import { stripeConfigured } from '@/lib/billing/stripe';
import { MOMO_OPERATORS, pawapayConfigured } from '@/lib/billing/pawapay';
import { BillingClient, type PaymentRow } from './_client';

export const dynamic = 'force-dynamic';

// Settings → Billing. Owner and admin pastor (REVIEW_ROLES = the roles the
// subscriptions/payments RLS lets read their own rows).
export default async function BillingPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { user, church } = await requireRole(REVIEW_ROLES);
  const lang = user.preferred_language;
  const sp = await searchParams;
  const checkout = typeof sp.checkout === 'string' ? sp.checkout : null;

  const supabase = await createClient();
  const [ent, sub, plans, volunteers, admins, paymentsRes] = await Promise.all([
    getEntitlements(church.id),
    loadSubscription(church.id),
    loadPlans(),
    countVolunteers(church.id),
    countAdmins(church.id),
    // Read with the member's own session: RLS scopes it to this church.
    supabase
      .from('payments')
      .select('id, created_at, provider, amount, currency, status, plan_code, cycle, period_start, period_end, failure_reason')
      .eq('church_id', church.id)
      .order('created_at', { ascending: false })
      .limit(24),
  ]);

  return (
    <div className="px-4 py-6 sm:px-8 sm:py-8">
      <PageHeading title={t('billing.title', lang)} subtitle={t('billing.subtitle', lang)} />
      <BillingClient
        lang={lang}
        entitlements={ent}
        subscription={
          sub
            ? {
                planCode: sub.plan_code,
                cycle: sub.cycle,
                status: sub.status,
                provider: sub.provider,
                periodEnd: sub.current_period_end,
                hasCardCustomer: !!sub.stripe_customer_id,
              }
            : null
        }
        plans={plans}
        usage={{ volunteers, admins }}
        payments={(paymentsRes.data ?? []) as PaymentRow[]}
        cardEnabled={stripeConfigured()}
        momoEnabled={pawapayConfigured()}
        operators={MOMO_OPERATORS.map((o) => ({ provider: o.provider, label: o.label, prefix: o.prefix }))}
        checkout={checkout}
      />
    </div>
  );
}
