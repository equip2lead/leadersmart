import { requireRole } from '@/lib/auth';
import { KIDS_ROLES } from '@/lib/roles';
import { FeatureGate } from '@/lib/billing/gate';

export default async function KioskLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Auth-only. RLS enforces data isolation to this church.
  await requireRole(KIDS_ROLES);
  return <FeatureGate feature="childrens_ministry">{children}</FeatureGate>;
}
