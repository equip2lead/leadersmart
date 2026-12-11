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
import { purgeTestData } from '@/lib/test-data-purge';

// Tenant actions. Owner-only: runPlatformAction('owner', ...) rejects support
// admins and non-admins before anything else runs.

async function tenantRow(id: unknown) {
  if (!isUuid(id)) throw new PlatformActionError('error.not_found');
  const admin = createAdminClient();
  const { data } = await admin.from('churches').select('id, name, status').eq('id', id).maybeSingle();
  if (!data) throw new PlatformActionError('error.not_found');
  return data as { id: string; name: string; status: 'active' | 'suspended' };
}

export async function setTenantSuspended(
  tenantId: string,
  suspend: boolean,
  reason: string,
): Promise<PlatformActionResult> {
  return runPlatformAction('owner', reason, async (me, why) => {
    const tenant = await tenantRow(tenantId);
    const target = suspend ? 'suspended' : 'active';
    if (tenant.status === target) return { ok: true, values: { name: tenant.name } };

    const admin = createAdminClient();
    const { error } = await admin
      .from('churches')
      .update(
        suspend
          ? { status: 'suspended', suspended_at: new Date().toISOString(), suspended_reason: why }
          : { status: 'active', suspended_at: null, suspended_reason: null },
      )
      .eq('id', tenant.id);
    if (error) throw error;

    await logPlatformAction(me, {
      action: suspend ? 'tenant.suspend' : 'tenant.unsuspend',
      targetType: 'tenant',
      targetId: tenant.id,
      targetLabel: tenant.name,
      reason: why,
      details: { from: tenant.status, to: target },
    });

    revalidatePath(`/platform/tenants/${tenant.id}`);
    revalidatePath('/platform/tenants');
    return { ok: true, values: { name: tenant.name } };
  });
}

export async function purgeTenantTestData(
  tenantId: string,
  reason: string,
): Promise<PlatformActionResult> {
  return runPlatformAction('owner', reason, async (me, why) => {
    const tenant = await tenantRow(tenantId);
    const admin = createAdminClient();
    const res = await purgeTestData(admin, tenant.id, 'platform');
    if (!res.ok) throw new Error(res.error);

    await logPlatformAction(me, {
      action: 'tenant.purge_test_data',
      targetType: 'tenant',
      targetId: tenant.id,
      targetLabel: tenant.name,
      reason: why,
      details: {
        per_table: res.perTable,
        total_rows: res.total,
        auth_users_deleted: res.authUsersDeleted,
        auth_users_orphaned: res.orphanedAuthUsers,
      },
    });

    revalidatePath(`/platform/tenants/${tenant.id}`);
    return { ok: true, values: { total: res.total, tables: res.tables } };
  });
}
