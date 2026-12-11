import 'server-only';

import { createAdminClient } from '@/lib/supabase/admin';
import type { PlatformAdmin } from './guard';

// Platform audit trail.
//
// Unlike the tenant logAudit(), this one THROWS when the insert fails. Every
// mutating platform action writes its row in the same request and before it
// reports success, so a missing row means the action must not claim to have
// happened cleanly. The table is append-only at the database level (trigger),
// and nothing in the app exposes an update or delete path.

export type PlatformAction =
  | 'tenant.suspend'
  | 'tenant.unsuspend'
  | 'tenant.purge_test_data'
  | 'user.reset_password'
  | 'user.disable_login'
  | 'user.enable_login'
  | 'platform_admin.add'
  | 'platform_admin.change_role'
  | 'platform_admin.remove'
  | 'contact.mark_handled'
  | 'contact.mark_unhandled'
  | 'billing.set_complimentary'
  | 'billing.change_plan'
  | 'billing.extend_period'
  | 'plan.update';

export const PLATFORM_ACTIONS: readonly PlatformAction[] = [
  'tenant.suspend',
  'tenant.unsuspend',
  'tenant.purge_test_data',
  'user.reset_password',
  'user.disable_login',
  'user.enable_login',
  'platform_admin.add',
  'platform_admin.change_role',
  'platform_admin.remove',
  'contact.mark_handled',
  'contact.mark_unhandled',
  'billing.set_complimentary',
  'billing.change_plan',
  'billing.extend_period',
  'plan.update',
];

export type PlatformTargetType = 'tenant' | 'user' | 'platform_admin' | 'contact_message' | 'plan';

export type PlatformAuditEntry = {
  action: PlatformAction;
  targetType: PlatformTargetType;
  targetId: string;
  /** Tenant name or email as it was at the time of the action. */
  targetLabel: string;
  reason?: string;
  details?: Record<string, unknown>;
};

export async function logPlatformAction(
  actor: PlatformAdmin,
  entry: PlatformAuditEntry,
): Promise<void> {
  const admin = createAdminClient();
  const { error } = await admin.from('platform_audit_log').insert({
    actor_user_id: actor.userId,
    actor_email: actor.email,
    action: entry.action,
    target_type: entry.targetType,
    target_id: entry.targetId,
    target_label: entry.targetLabel,
    details: { ...(entry.details ?? {}), ...(entry.reason ? { reason: entry.reason } : {}) },
  });
  if (error) {
    console.error('[platform] audit insert failed', error.message);
    throw new Error('audit_failed');
  }
}
