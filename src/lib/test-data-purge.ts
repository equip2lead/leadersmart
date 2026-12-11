import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';
import { createAdminClient, hasAdminKey } from '@/lib/supabase/admin';

// The one implementation of "remove this tenant's test data".
//
// Two callers, one body:
//   - Settings → Danger (tenant owner, own tenant): `db` is the owner's
//     session client and the SQL entry point is cleanup_test_data(), which
//     re-checks the owner role and resolves the tenant from auth.uid().
//   - /platform tenant detail (platform owner): `db` is the service-role client
//     and the entry point is cleanup_test_data_for_church(id), which only the
//     service role can execute.
// Both SQL entry points run the same function body (see the platform
// foundation migration), and both TS callers run this.

export type PurgeOutcome =
  | {
      ok: true;
      total: number;
      tables: number;
      perTable: Record<string, number>;
      authUsersDeleted: number;
      orphanedAuthUsers: string[];
    }
  | { ok: false; error: string };

export async function purgeTestData(
  db: SupabaseClient,
  churchId: string,
  entry: 'own_tenant' | 'platform',
): Promise<PurgeOutcome> {
  // Collected before the purge: once the users rows are gone there is nothing
  // left pointing at the auth accounts behind them, and an orphaned auth.user
  // is invisible in the app but still occupies its email address.
  const { data: testUsers, error: lookupError } = await db
    .from('users')
    .select('id')
    .eq('church_id', churchId)
    .eq('is_test_data', true);
  if (lookupError) return { ok: false, error: lookupError.message };
  const authIds = (testUsers ?? []).map((u) => u.id as string);

  const { data, error } =
    entry === 'own_tenant'
      ? await db.rpc('cleanup_test_data')
      : await db.rpc('cleanup_test_data_for_church', { p_church: churchId });
  if (error) return { ok: false, error: error.message };

  const rows = (data ?? []) as Array<{ table_name: string; deleted_count: number }>;
  const perTable: Record<string, number> = {};
  let total = 0;
  for (const r of rows) {
    const n = Number(r.deleted_count);
    perTable[r.table_name] = n;
    total += n;
  }

  // Best-effort, and deliberately after the rows are gone. A missing service
  // key or a failed delete here leaves an unusable auth account behind, which
  // is untidy; refusing the whole purge over it would leave the fixture in
  // place, which is worse. Reported to the caller for its audit entry.
  const orphanedAuthUsers: string[] = [];
  if (authIds.length > 0 && hasAdminKey()) {
    const admin = createAdminClient();
    for (const id of authIds) {
      const { error: delError } = await admin.auth.admin.deleteUser(id);
      if (delError) orphanedAuthUsers.push(id);
    }
  } else if (authIds.length > 0) {
    orphanedAuthUsers.push(...authIds);
  }

  return {
    ok: true,
    total,
    tables: rows.length,
    perTable,
    authUsersDeleted: authIds.length - orphanedAuthUsers.length,
    orphanedAuthUsers,
  };
}
