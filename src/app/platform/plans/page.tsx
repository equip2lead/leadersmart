import { requirePlatformAdmin } from '@/lib/platform/guard';
import { platformLang } from '@/lib/platform/queries';
import { pt } from '@/lib/platform/i18n';
import { loadPlans } from '@/lib/billing/entitlements';
import { PHeading } from '../_components/ui';
import { PlanEditor } from './_editor';

export const dynamic = 'force-dynamic';

// Owner only (support gets the same 404 as anyone else).
export default async function PlatformPlansPage() {
  const me = await requirePlatformAdmin('owner');
  const [lang, plans] = await Promise.all([platformLang(me), loadPlans({ includeInactive: true })]);
  return (
    <div>
      <PHeading title={pt('plans.title', lang)} subtitle={pt('plans.subtitle', lang)} />
      <div className="grid gap-4 xl:grid-cols-3">
        {plans.map((p) => (
          <PlanEditor key={p.code} lang={lang} plan={p} />
        ))}
      </div>
    </div>
  );
}
