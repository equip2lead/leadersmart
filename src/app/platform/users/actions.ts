'use server';

import { createClient as createSupabaseClient } from '@supabase/supabase-js';
import { revalidatePath } from 'next/cache';
import { createAdminClient } from '@/lib/supabase/admin';
import { logPlatformAction } from '@/lib/platform/audit';
import {
  PlatformActionError,
  runPlatformAction,
  type PlatformActionResult,
} from '@/lib/platform/action';
import { directoryUser } from '@/lib/platform/queries';

// User actions. Neither may target a platform admin — staff accounts are
// managed on the Platform team page, never from here.

async function targetUser(userId: unknown) {
  const u = await directoryUser(String(userId ?? ''));
  if (!u) throw new PlatformActionError('error.not_found');
  if (u.is_platform_admin) throw new PlatformActionError('error.protected_user');
  if (!u.email) throw new PlatformActionError('error.no_email');
  return u as typeof u & { email: string };
}

function appBaseUrl(): string {
  const raw =
    process.env.NEXT_PUBLIC_APP_URL ||
    process.env.NEXT_PUBLIC_SITE_URL ||
    process.env.NEXT_PUBLIC_VERCEL_URL ||
    'https://leadersmart.app';
  return (raw.startsWith('http') ? raw : `https://${raw}`).replace(/\/$/, '');
}

/** Owner + support. Sends the standard Supabase recovery email with the same
    redirect target as /forgot-password, so the allowlisted URL and the
    /reset-password screen are unchanged. */
export async function sendPasswordReset(
  userId: string,
  reason: string,
): Promise<PlatformActionResult> {
  return runPlatformAction('support', reason, async (me, why) => {
    const u = await targetUser(userId);

    // Anon key + implicit flow: the reset is requested here but completed in
    // the user's browser, so there is no PKCE verifier to hold. /auth/confirm
    // forwards fragment-style links to /auth/recovery.
    const anon = createSupabaseClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      { auth: { persistSession: false, autoRefreshToken: false, flowType: 'implicit' } },
    );
    const { error } = await anon.auth.resetPasswordForEmail(u.email, {
      redirectTo: `${appBaseUrl()}/auth/confirm?next=/reset-password`,
    });
    if (error) throw error;

    await logPlatformAction(me, {
      action: 'user.reset_password',
      targetType: 'user',
      targetId: u.user_id,
      targetLabel: u.email,
      reason: why,
    });
    return { ok: true, values: { email: u.email } };
  });
}

/** Owner only. Supabase auth ban: ~100 years to disable, 'none' to lift. */
export async function setLoginDisabled(
  userId: string,
  disabled: boolean,
  reason: string,
): Promise<PlatformActionResult> {
  return runPlatformAction('owner', reason, async (me, why) => {
    const u = await targetUser(userId);
    if (u.user_id === me.userId) throw new PlatformActionError('error.self');

    const admin = createAdminClient();
    const { error } = await admin.auth.admin.updateUserById(u.user_id, {
      ban_duration: disabled ? '876000h' : 'none',
    });
    if (error) throw error;

    await logPlatformAction(me, {
      action: disabled ? 'user.disable_login' : 'user.enable_login',
      targetType: 'user',
      targetId: u.user_id,
      targetLabel: u.email,
      reason: why,
      details: u.church_name ? { tenant: u.church_name, tenant_role: u.tenant_role } : undefined,
    });

    revalidatePath('/platform/users');
    return { ok: true, values: { email: u.email } };
  });
}
