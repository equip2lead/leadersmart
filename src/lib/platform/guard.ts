import 'server-only';

import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient, hasAdminKey } from '@/lib/supabase/admin';

// The platform-admin gate.
//
// "Platform admin" is LeaderSmart staff, across every tenant. It is not a
// tenant role and does not live on public.users: membership is a row in
// platform_admins, which has RLS on and no policies, so only the service role
// can read it. That is also why this lookup cannot use the caller's session.
//
// Refusals are 404, never 403. A non-admin who guesses /platform should learn
// nothing about whether the area exists.
//
// Called at the top of EVERY /platform page and EVERY platform server action.
// The /platform layout calls it too, but a layout is not a guard on its own:
// server actions are separate entry points and never pass through it.

export type PlatformRole = 'owner' | 'support';

export type PlatformAdmin = {
  userId: string;
  email: string;
  role: PlatformRole;
};

const RANK: Record<PlatformRole, number> = { support: 1, owner: 2 };

/** True if `have` satisfies `need` (owner ⊇ support). */
export function platformRoleAtLeast(have: PlatformRole, need: PlatformRole): boolean {
  return RANK[have] >= RANK[need];
}

/**
 * The platform role for an auth user id, or null. For routing decisions
 * (where to send someone after sign-in) — not an authorisation check on its
 * own; pages and actions use requirePlatformAdmin / assertPlatformAdmin.
 */
export async function platformRoleFor(userId: string): Promise<PlatformRole | null> {
  if (!hasAdminKey()) return null;
  const admin = createAdminClient();
  const { data, error } = await admin
    .from('platform_admins')
    .select('role')
    .eq('user_id', userId)
    .maybeSingle();
  if (error || !data) return null;
  const role = data.role as string;
  return role === 'owner' || role === 'support' ? role : null;
}

async function resolve(minRole: PlatformRole): Promise<PlatformAdmin | null> {
  // The session is read with getUser(), which revalidates the JWT with the
  // auth server, not getSession(), which trusts the cookie.
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user || !user.email) return null;

  const role = await platformRoleFor(user.id);
  if (!role || !platformRoleAtLeast(role, minRole)) return null;

  return { userId: user.id, email: user.email, role };
}

/** For route handlers, which answer with their own 404 response. */
export async function getPlatformAdminOrNull(
  minRole: PlatformRole = 'support',
): Promise<PlatformAdmin | null> {
  return resolve(minRole);
}

/** For page loaders and layouts. Not allowed → 404. */
export async function requirePlatformAdmin(
  minRole: PlatformRole = 'support',
): Promise<PlatformAdmin> {
  const me = await resolve(minRole);
  if (!me) notFound();
  return me;
}

/** Thrown by assertPlatformAdmin. The message is deliberately the same as a
    missing route's, so a direct action call reveals nothing either. */
export class PlatformNotFoundError extends Error {
  constructor() {
    super('Not found');
    this.name = 'PlatformNotFoundError';
  }
}

/** For server actions. Not allowed → throws (the caller gets a generic error). */
export async function assertPlatformAdmin(
  minRole: PlatformRole = 'support',
): Promise<PlatformAdmin> {
  const me = await resolve(minRole);
  if (!me) throw new PlatformNotFoundError();
  return me;
}
