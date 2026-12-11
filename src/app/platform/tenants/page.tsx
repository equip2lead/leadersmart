import Link from 'next/link';
import { Download } from 'lucide-react';
import { requirePlatformAdmin } from '@/lib/platform/guard';
import { PAGE_SIZE, loadTenants, parseTenantFilters, platformLang } from '@/lib/platform/queries';
import { pdate, pt } from '@/lib/platform/i18n';
import { countryName } from '@/lib/platform/format';
import {
  FieldLabel,
  FilterBar,
  OnOff,
  PHeading,
  Pager,
  StatusBadge,
  Table,
  TypeBadge,
  fieldCls,
  td,
} from '../_components/ui';

export const dynamic = 'force-dynamic';

export default async function PlatformTenantsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const me = await requirePlatformAdmin('support');
  const f = parseTenantFilters(await searchParams);
  const [lang, { rows, total }] = await Promise.all([platformLang(me), loadTenants(f)]);

  const params: Record<string, string> = {};
  if (f.q) params.q = f.q;
  if (f.type) params.type = f.type;
  if (f.status) params.status = f.status;
  if (f.whatsapp) params.whatsapp = f.whatsapp;
  if (f.sort !== 'created') params.sort = f.sort;
  const exportHref = `/platform/tenants/export?${new URLSearchParams(params).toString()}`;

  return (
    <div>
      <PHeading
        title={pt('tenants.title', lang)}
        subtitle={pt('tenants.subtitle', lang)}
        actions={
          <a
            href={exportHref}
            className="inline-flex items-center gap-2 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm font-semibold text-ink hover:bg-gray-50"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            {pt('common.export_csv', lang)}
          </a>
        }
      />

      <FilterBar lang={lang}>
        <FieldLabel label={pt('common.search', lang)}>
          <input name="q" defaultValue={f.q} placeholder={pt('tenants.search_placeholder', lang)} className={`${fieldCls} w-64`} />
        </FieldLabel>
        <FieldLabel label={pt('tenants.filter.type', lang)}>
          <select name="type" defaultValue={f.type} className={fieldCls}>
            <option value="">{pt('common.all', lang)}</option>
            <option value="church">{pt('common.church', lang)}</option>
            <option value="ministry">{pt('common.ministry', lang)}</option>
          </select>
        </FieldLabel>
        <FieldLabel label={pt('tenants.filter.status', lang)}>
          <select name="status" defaultValue={f.status} className={fieldCls}>
            <option value="">{pt('common.all', lang)}</option>
            <option value="active">{pt('common.active', lang)}</option>
            <option value="suspended">{pt('common.suspended', lang)}</option>
          </select>
        </FieldLabel>
        <FieldLabel label={pt('tenants.filter.whatsapp', lang)}>
          <select name="whatsapp" defaultValue={f.whatsapp} className={fieldCls}>
            <option value="">{pt('common.all', lang)}</option>
            <option value="on">{pt('common.on', lang)}</option>
            <option value="off">{pt('common.off', lang)}</option>
          </select>
        </FieldLabel>
        <FieldLabel label={pt('tenants.sort', lang)}>
          <select name="sort" defaultValue={f.sort} className={fieldCls}>
            <option value="created">{pt('tenants.sort.created', lang)}</option>
            <option value="activity">{pt('tenants.sort.activity', lang)}</option>
          </select>
        </FieldLabel>
      </FilterBar>

      <Table
        lang={lang}
        empty={rows.length === 0}
        head={[
          pt('tenants.col.name', lang),
          pt('tenants.col.type', lang),
          pt('tenants.col.country', lang),
          pt('tenants.col.owner', lang),
          pt('tenants.col.created', lang),
          pt('tenants.col.activity', lang),
          pt('tenants.col.users', lang),
          pt('tenants.col.volunteers', lang),
          pt('tenants.col.whatsapp', lang),
          pt('tenants.col.status', lang),
          pt('tenants.col.plan', lang),
        ]}
      >
        {rows.map((r) => (
          <tr key={r.id} className="hover:bg-gray-50">
            <td className={td}>
              <Link href={`/platform/tenants/${r.id}`} className="font-semibold text-indigo-royal-700 hover:underline">
                {r.name}
              </Link>
            </td>
            <td className={td}>
              <TypeBadge type={r.organization_type} lang={lang} />
            </td>
            <td className={td}>{countryName(r.country, lang)}</td>
            <td className={td}>{r.owner_email ?? pt('common.none', lang)}</td>
            <td className={td}>{pdate(r.created_at, lang)}</td>
            <td className={td}>{pdate(r.last_activity, lang)}</td>
            <td className={`${td} text-right`}>{r.users_count}</td>
            <td className={`${td} text-right`}>{r.volunteers_count}</td>
            <td className={td}>
              <OnOff on={r.whatsapp_enabled} lang={lang} />
            </td>
            <td className={td}>
              <StatusBadge status={r.status} lang={lang} />
            </td>
            <td className={td}>
              <span className="font-semibold text-ink">{(r.plan_code ?? 'free').toUpperCase()}</span>
              <span className="block text-[11px] text-muted">
                {pt(`billing.status.${r.sub_status ?? 'free'}`, lang)}
                {r.sub_provider && r.sub_provider !== 'none' ? ` · ${pt(`billing.provider.${r.sub_provider}`, lang)}` : ''}
                {r.period_end && r.sub_status !== 'complimentary' ? ` · ${pdate(r.period_end, lang)}` : ''}
              </span>
            </td>
          </tr>
        ))}
      </Table>

      <Pager basePath="/platform/tenants" params={params} page={f.page} total={total} pageSize={PAGE_SIZE} lang={lang} />
    </div>
  );
}
