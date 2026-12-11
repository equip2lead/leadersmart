import Link from 'next/link';
import { Lock } from 'lucide-react';
import { t } from '@/lib/i18n';
import { loadPlans } from '@/lib/billing/entitlements';
import type { Feature } from '@/lib/billing/plans';
import { REVIEW_ROLES } from '@/lib/roles';
import type { AppLanguage, UserRole } from '@/lib/types';

/** Cheapest active plan that includes the feature, for "Available on X". */
async function requiredPlanName(feature: Feature, lang: AppLanguage): Promise<string> {
  const plans = await loadPlans();
  const p = plans.find((pl) => pl.features.includes(feature));
  return p ? (lang === 'fr' ? p.name_fr : p.name) : 'Pro';
}

/**
 * Shown in place of a page (or a section) the church's plan does not include.
 * Owners and admin pastors get an Upgrade link; everyone else is told who
 * can upgrade. Nothing is deleted while locked: upgrading brings it all back.
 */
export async function LockedFeature({
  feature,
  lang,
  role,
  compact = false,
}: {
  feature: Feature;
  lang: AppLanguage;
  role: UserRole;
  compact?: boolean;
}) {
  const plan = await requiredPlanName(feature, lang);
  const canUpgrade = REVIEW_ROLES.includes(role);
  const body = (
    <div className={compact ? 'flex items-start gap-3' : 'mx-auto max-w-md text-center'}>
      <div
        className={
          (compact ? '' : 'mx-auto ') +
          'flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-gold-warm-100 text-gold-warm-700'
        }
      >
        <Lock className="h-5 w-5" aria-hidden="true" />
      </div>
      <div className={compact ? 'min-w-0' : 'mt-4'}>
        <h2 className="text-base font-semibold text-ink">{t(`billing.feature.${feature}`, lang)}</h2>
        <p className="mt-1 text-sm text-body">
          {t('billing.locked.body', lang).replace('{plan}', plan)}
        </p>
        {canUpgrade ? (
          <Link href="/settings/billing" className="btn-gold mt-4 inline-flex px-4 py-2">
            {t('billing.locked.upgrade', lang)}
          </Link>
        ) : (
          <p className="mt-3 text-xs text-muted">{t('billing.locked.ask_owner', lang)}</p>
        )}
      </div>
    </div>
  );
  return compact ? (
    <div className="rounded-xl border border-gold-warm-200 bg-gold-warm-50/50 p-4">{body}</div>
  ) : (
    <div className="px-4 py-12 sm:px-8">
      <div className="card py-10">{body}</div>
    </div>
  );
}
