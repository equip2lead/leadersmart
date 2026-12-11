'use server';

import { revalidatePath } from 'next/cache';
import { getMe } from '@/lib/auth';
import { isOwner } from '@/lib/roles';
import { createClient } from '@/lib/supabase/server';
import { purgeTestData } from '@/lib/test-data-purge';
import { logAudit } from '@/lib/audit';

export type PurgeResult =
  | { ok: true; total: number; tables: number; perTable: Record<string, number> }
  | { ok: false; error: string };

/**
 * Delete every fixture row in the caller's own tenant.
 *
 * Lives in Settings → Danger rather than on the Rotation volunteers page,
 * which is where the only previous purge control sat. That button is gated on
 * canUseRotation(), so a ministry could never reach it — and a ministry is
 * exactly the kind of tenant that gets seeded with branches, leaders and
 * reports and then needs them gone. A tenant-wide purge belongs on a
 * tenant-wide screen.
 *
 * The SQL function does the deleting and the owner check; this action repeats
 * the role check in front of it. Defence in depth, same as everywhere else:
 * an RLS or definer-function refusal arrives as an exception or zero rows,
 * which is a worse thing to render than a plain "not allowed".
 */
export async function purgeAllTestData(): Promise<PurgeResult> {
  const me = await getMe();
  if (!isOwner(me.user.role)) return { ok: false, error: 'not_owner' };

  const supabase = await createClient();
  const res = await purgeTestData(supabase, me.church.id, 'own_tenant');
  if (!res.ok) return { ok: false, error: res.error };
  const { total, tables, perTable, authUsersDeleted, orphanedAuthUsers } = res;

  await logAudit({
    churchId: me.church.id,
    userId: me.user.id,
    action: 'update',
    entityType: 'church',
    entityId: me.church.id,
    afterValue: {
      purged_test_data: perTable,
      total_rows: total,
      auth_users_deleted: authUsersDeleted,
      auth_users_orphaned: orphanedAuthUsers,
    },
  });

  revalidatePath('/settings/danger');
  revalidatePath('/admin');
  revalidatePath('/admin/rotation/volunteers');

  return { ok: true, total, tables, perTable };
}
