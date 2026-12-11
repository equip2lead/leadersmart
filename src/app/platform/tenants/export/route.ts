import { NextResponse, type NextRequest } from 'next/server';
import { getPlatformAdminOrNull } from '@/lib/platform/guard';
import { loadTenants, parseTenantFilters } from '@/lib/platform/queries';
import { csvField } from '@/lib/platform/format';

export const dynamic = 'force-dynamic';

// CSV of the tenant list under the current filters (all pages). Same guard as
// the pages; a non-admin gets the same 404 as any unknown path.
export async function GET(request: NextRequest) {
  const me = await getPlatformAdminOrNull('support');
  if (!me) return new NextResponse('Not found', { status: 404 });

  const sp = Object.fromEntries(request.nextUrl.searchParams.entries());
  const { rows } = await loadTenants(parseTenantFilters(sp), { all: true });

  const header = [
    'name', 'type', 'country', 'city', 'owner_email', 'created_at', 'last_activity',
    'users', 'volunteers', 'whatsapp_enabled', 'status',
    'plan', 'billing_status', 'cycle', 'provider', 'period_end',
  ];
  const lines = [header.join(',')];
  for (const r of rows) {
    lines.push(
      [
        r.name, r.organization_type, r.country, r.city, r.owner_email, r.created_at,
        r.last_activity, r.users_count, r.volunteers_count, r.whatsapp_enabled, r.status,
        r.plan_code, r.sub_status, r.sub_cycle, r.sub_provider, r.period_end,
      ]
        .map(csvField)
        .join(','),
    );
  }

  const stamp = new Date().toISOString().slice(0, 10);
  return new NextResponse(`﻿${lines.join('\r\n')}\r\n`, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="leadersmart-tenants-${stamp}.csv"`,
      'Cache-Control': 'no-store',
    },
  });
}
