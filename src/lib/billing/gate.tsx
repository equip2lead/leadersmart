import 'server-only';

import { getMe } from '@/lib/auth';
import { LockedFeature } from '@/components/billing/locked-feature';
import { canAccess } from './entitlements';
import type { Feature } from './plans';

/**
 * Layout-level gate for a whole section. Renders the section when the plan
 * includes the feature, otherwise the padlock panel (inside the normal app
 * shell, which the parent layout already rendered).
 *
 * UI only. Server actions in the section check canAccess() themselves.
 */
export async function FeatureGate({ feature, children }: { feature: Feature; children: React.ReactNode }) {
  const { user, church } = await getMe();
  if (await canAccess(church.id, feature)) return <>{children}</>;
  return <LockedFeature feature={feature} lang={user.preferred_language} role={user.role} />;
}
