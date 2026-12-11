import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { requirePlatformAdmin } from '@/lib/platform/guard';
import { loadTenant, loadTenantDetail, platformLang } from '@/lib/platform/queries';
import { pdate, pfill, pt } from '@/lib/platform/i18n';
import { countryName } from '@/lib/platform/format';
import { t } from '@/lib/i18n';
import { Section, StatusBadge, Table, TypeBadge, td } from '../../_components/ui';
import { TenantActions } from './_actions';
import { TenantBillingActions } from './_billing';

export const dynamic = 'force-dynamic';

export default async function PlatformTenantPage({ params }: { params: Promise<{ id: string }> }) {
  const me = await requirePlatformAdmin('support');
  const { id } = await params;
  const [lang, tenant] = await Promise.all([platformLang(me), loadTenant(id)]);
  if (!tenant) notFound();

  const { members, counts, whatsapp, activity } = await loadTenantDetail(tenant);
  const isMinistry = tenant.organization_type === 'ministry';

  const countRows: Array<[string, number]> = [
    ['tenant.count.departments', counts.departments],
    ['tenant.count.events', counts.events],
    ['tenant.count.leaders', counts.leaders],
    ...(isMinistry
      ? ([
          ['tenant.count.branches', counts.branches],
          ['tenant.count.zones', counts.zones],
          ['tenant.count.reports', counts.reports],
        ] as Array<[string, number]>)
      : ([
          ['tenant.count.volunteers', counts.volunteers],
          ['tenant.count.rotation_groups', counts.rotationGroups],
          ['tenant.count.schedules', counts.schedules],
        ] as Array<[string, number]>)),
  ];

  return (
    <div>
      <Link href="/platform/tenants" className="mb-4 inline-flex items-center gap-1 text-sm text-muted hover:text-ink">
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        {pt('tenant.back', lang)}
      </Link>

      <div className="mb-6 rounded-xl border border-gray-100 bg-white p-5 shadow-card">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="mr-2 text-2xl font-bold tracking-tight text-ink">{tenant.name}</h1>
          <TypeBadge type={tenant.organization_type} lang={lang} />
          <StatusBadge status={tenant.status} lang={lang} />
        </div>
        <p className="mt-2 text-sm text-body">
          {pfill('tenant.created', lang, { date: pdate(tenant.created_at, lang) })} ·{' '}
          {pfill('tenant.owner', lang, { email: tenant.owner_email ?? pt('common.none', lang) })} ·{' '}
          {countryName(tenant.country, lang)}
          {tenant.city ? `, ${tenant.city}` : ''}
        </p>
        {tenant.status === 'suspended' && (
          <p className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
            {pfill('tenant.suspended_since', lang, {
              date: pdate(tenant.suspended_at, lang, true),
              reason: tenant.suspended_reason ?? pt('common.none', lang),
            })}
          </p>
        )}
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Section title={pt('tenant.counts', lang)}>
          <dl className="grid grid-cols-2 gap-3">
            {countRows.map(([key, n]) => (
              <div key={key} className="rounded-lg bg-gray-50 px-3 py-2">
                <dt className="text-xs text-muted">{pt(key, lang)}</dt>
                <dd className="text-lg font-bold text-ink">{n}</dd>
              </div>
            ))}
          </dl>
        </Section>

        <Section title={pt('tenant.whatsapp', lang)}>
          {whatsapp ? (
            <dl className="space-y-2 text-sm">
              <Row label={pt('tenant.wa.provider', lang)} value={whatsapp.provider} />
              <Row label={pt('tenant.wa.enabled', lang)} value={pt(whatsapp.is_enabled ? 'common.yes' : 'common.no', lang)} />
              <Row
                label={pt('tenant.wa.configured', lang)}
                value={pt(tenant.whatsapp_configured ? 'common.yes' : 'common.no', lang)}
              />
              <Row
                label={pt('tenant.wa.last_test', lang)}
                value={`${pdate(whatsapp.last_test_sent_at, lang, true)}${whatsapp.last_test_status ? ` · ${whatsapp.last_test_status}` : ''}`}
              />
              <Row
                label={pt('tenant.wa.last_30', lang)}
                value={pfill('tenant.wa.sent_failed', lang, { sent: whatsapp.sent30, failed: whatsapp.failed30 })}
              />
            </dl>
          ) : (
            <p className="text-sm text-muted">{pt('tenant.wa.none', lang)}</p>
          )}
        </Section>

        <Section title={pt('tenant.actions', lang)}>
          <p className="text-xs text-muted">{pt('tenant.actions.note', lang)}</p>
          {/* Support admins get no buttons at all; the actions refuse them too. */}
          {me.role === 'owner' && (
            <TenantActions
              lang={lang}
              tenantId={tenant.id}
              name={tenant.name}
              suspended={tenant.status === 'suspended'}
            />
          )}
        </Section>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Section title={pt('billing.section', lang)} className="lg:col-span-2">
          <dl className="space-y-2 text-sm">
            <Row label={pt('billing.plan', lang)} value={(tenant.plan_code ?? 'free').toUpperCase()} />
            <Row label={pt('billing.status', lang)} value={pt(`billing.status.${tenant.sub_status ?? 'free'}`, lang)} />
            <Row label={pt('billing.cycle', lang)} value={tenant.sub_cycle ? pt(`billing.cycle.${tenant.sub_cycle}`, lang) : pt('common.none', lang)} />
            <Row label={pt('billing.provider', lang)} value={pt(`billing.provider.${tenant.sub_provider ?? 'none'}`, lang)} />
            <Row label={pt('billing.period_end', lang)} value={tenant.sub_status === 'complimentary' ? pt('billing.forever', lang) : pdate(tenant.period_end, lang)} />
          </dl>
        </Section>
        <Section title={pt('billing.overrides', lang)}>
          {me.role === 'owner' ? (
            <TenantBillingActions lang={lang} tenantId={tenant.id} name={tenant.name} />
          ) : (
            <p className="text-xs text-muted">{pt('billing.owner_only', lang)}</p>
          )}
        </Section>
      </div>

      <h2 className="mb-3 mt-8 text-sm font-semibold text-ink">{pt('tenant.members', lang)}</h2>
      <Table
        lang={lang}
        empty={members.length === 0}
        head={[
          pt('tenant.col.name', lang),
          pt('tenant.col.email', lang),
          pt('tenant.col.role', lang),
          pt('tenant.col.last_sign_in', lang),
        ]}
      >
        {members.map((m) => (
          <tr key={m.user_id}>
            <td className={td}>{m.full_name ?? pt('common.none', lang)}</td>
            <td className={td}>{m.email ?? pt('common.none', lang)}</td>
            <td className={td}>{m.tenant_role ? t(`role.${m.tenant_role}`, lang) : pt('common.none', lang)}</td>
            <td className={td}>{pdate(m.last_sign_in_at, lang, true)}</td>
          </tr>
        ))}
      </Table>

      <h2 className="mb-3 mt-8 text-sm font-semibold text-ink">{pt('tenant.activity', lang)}</h2>
      {activity.length === 0 ? (
        <p className="text-sm text-muted">{pt('tenant.activity.none', lang)}</p>
      ) : (
        <ul className="divide-y divide-gray-50 rounded-xl border border-gray-100 bg-white text-sm shadow-card">
          {activity.map((a, i) => (
            <li key={i} className="flex flex-wrap gap-x-3 px-4 py-2">
              <span className="w-40 shrink-0 text-muted">{pdate(a.created_at, lang, true)}</span>
              <span className="font-mono text-xs text-ink">
                {a.action} · {a.entity_type}
              </span>
              <span className="text-body">{a.actor ?? ''}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-muted">{label}</dt>
      <dd className="text-right font-medium text-ink">{value}</dd>
    </div>
  );
}
