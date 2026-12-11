'use client';

import { createContext, useContext } from 'react';
import type { Entitlements, Feature } from '@/lib/billing/plans';

// Client side of the entitlements helper. AppShell computes entitlements on
// the server and provides them here, so client components can hide or lock
// controls without another round-trip. Display only: every gated server
// action and page re-checks on the server.

const Ctx = createContext<Entitlements | null>(null);

export function EntitlementsProvider({ value, children }: { value: Entitlements; children: React.ReactNode }) {
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useEntitlements(): Entitlements | null {
  return useContext(Ctx);
}

export function useCanAccess(feature: Feature): boolean {
  const e = useContext(Ctx);
  return !!e && e.features.includes(feature);
}
