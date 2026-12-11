import { FeatureGate } from '@/lib/billing/gate';

// Plan gate for this section (UI). Its server actions re-check canAccess().
export default function Layout({ children }: { children: React.ReactNode }) {
  return <FeatureGate feature="leader_development">{children}</FeatureGate>;
}
