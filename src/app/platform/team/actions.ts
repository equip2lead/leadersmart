'use server';

import { revalidatePath } from 'next/cache';
import { createAdminClient } from '@/lib/supabase/admin';
import { logPlatformAction } from '@/lib/platform/audit';
import {
  PlatformActionError,
  isUuid,
  runPlatformAction,
  type PlatformActionResult,
} from '@/lib/platform/action';
import type { PlatformRole } from '@/lib/platform/guard';

// Platform team management. Owner-only. Guards, in the app and (for the last
// owner) also in the database:
//   - nobody can remove or demote themselves
//   - the last owner cannot be removed or demoted

function parseRole(v: unknown): PlatformRole {
  if (v === 'owner' || v === 'support') return v;
  throw new PlatformActionError('error.generic');
}

async function ownerCount(): Promise<number> {
  const admin = createAdminClient();
  const { count } = await admin
    .from('platform_admins')
    .select('user_id', { count: 'exact', head: true })
    .eq('role', 'owner');
  return count ?? 0;
}

async function member(userId: unknown) {
  if (!isUuid(userId)) throw new PlatformActionError('error.not_found');
  const admin = createAdminClient();
  const { data } = await admin.from('platform_admins').select('user_id, role').eq('user_id', userId).maybeSingle();
  if (!data) throw new PlatformActionError('error.not_found');
  const { data: u } = await admin.auth.admin.getUserById(userId);
  return { userId: data.user_id as string, role: data.role as PlatformRole, email: u.user?.email ?? userId };
}

/** DB trigger refusal → the same message as the app-level check. */
function mapDbError(e: { message?: string } | null) {
  if (e?.message?.includes('last owner')) throw new PlatformActionError('error.last_owner');
  if (e) throw e;
}

export async function addPlatformAdmin(
  email: string,
  role: string,
  reason: string,
): Promise<PlatformActionResult> {
  return runPlatformAction('owner', reason, async (me, why) => {
    const r = parseRole(role);
    const clean = String(email ?? '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) throw new PlatformActionError('error.no_such_user');

    const admin = createAdminClient();
    // Existing accounts only — this never creates or invites a user.
    const { data: found } = await admin
      .rpc('platform_user_directory')
      .select('user_id, email, is_platform_admin')
      .ilike('email', clean)
      .limit(2);
    const rows = (found ?? []) as Array<{ user_id: string; email: string; is_platform_admin: boolean }>;
    const target = rows.find((x) => x.email.toLowerCase() === clean);
    if (!target) throw new PlatformActionError('error.no_such_user');
    if (target.is_platform_admin) throw new PlatformActionError('error.already_admin');

    const { error } = await admin
      .from('platform_admins')
      .insert({ user_id: target.user_id, role: r, created_by: me.userId });
    if (error) throw error;

    await logPlatformAction(me, {
      action: 'platform_admin.add',
      targetType: 'platform_admin',
      targetId: target.user_id,
      targetLabel: target.email,
      reason: why,
      details: { role: r },
    });
    revalidatePath('/platform/team');
    return { ok: true, values: { email: target.email } };
  });
}

export async function changePlatformRole(
  userId: string,
  role: string,
  reason: string,
): Promise<PlatformActionResult> {
  return runPlatformAction('owner', reason, async (me, why) => {
    const r = parseRole(role);
    const m = await member(userId);
    if (m.userId === me.userId) throw new PlatformActionError('error.self');
    if (m.role === r) return { ok: true, values: { email: m.email } };
    if (m.role === 'owner' && r !== 'owner' && (await ownerCount()) <= 1) {
      throw new PlatformActionError('error.last_owner');
    }

    const admin = createAdminClient();
    const { error } = await admin.from('platform_admins').update({ role: r }).eq('user_id', m.userId);
    mapDbError(error);

    await logPlatformAction(me, {
      action: 'platform_admin.change_role',
      targetType: 'platform_admin',
      targetId: m.userId,
      targetLabel: m.email,
      reason: why,
      details: { from: m.role, to: r },
    });
    revalidatePath('/platform/team');
    return { ok: true, values: { email: m.email } };
  });
}

export async function removePlatformAdmin(
  userId: string,
  reason: string,
): Promise<PlatformActionResult> {
  return runPlatformAction('owner', reason, async (me, why) => {
    const m = await member(userId);
    if (m.userId === me.userId) throw new PlatformActionError('error.self');
    if (m.role === 'owner' && (await ownerCount()) <= 1) {
      throw new PlatformActionError('error.last_owner');
    }

    const admin = createAdminClient();
    const { error } = await admin.from('platform_admins').delete().eq('user_id', m.userId);
    mapDbError(error);

    await logPlatformAction(me, {
      action: 'platform_admin.remove',
      targetType: 'platform_admin',
      targetId: m.userId,
      targetLabel: m.email,
      reason: why,
      details: { role: m.role },
    });
    revalidatePath('/platform/team');
    return { ok: true, values: { email: m.email } };
  });
}
