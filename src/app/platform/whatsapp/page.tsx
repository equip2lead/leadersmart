import Link from 'next/link';
import { cn } from '@/lib/cn';
import { requirePlatformAdmin } from '@/lib/platform/guard';
import { loadWhatsAppHealth, platformLang } from '@/lib/platform/queries';
import { pt } from '@/lib/platform/i18n';
import { Kpi, OnOff, PHeading, Section, Table, TypeBadge, td } from '../_components/ui';

export const dynamic = 'force-dynamic';

const rate = (sent: number, failed: number) =>
  sent + failed === 0 ? '0%' : `${Math.round((failed / (sent + failed)) * 1000) / 10}%`;

export default async function PlatformWhatsAppPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const me = await requirePlatformAdmin('support');
  const sp = await searchParams;
  const days: 7 | 30 = (Array.isArray(sp.days) ? sp.days[0] : sp.days) === '7' ? 7 : 30;
  const [lang, h] = await Promise.all([platformLang(me), loadWhatsAppHealth(days)]);

  return (
    <div>
      <PHeading
        title={pt('wa.title', lang)}
        subtitle={pt('wa.subtitle', lang)}
        actions={
          <div className="inline-flex rounded-lg border border-gray-200 bg-white p-0.5 text-sm">
            {([7, 30] as const).map((d) => (
              <Link
                key={d}
                href={`/platform/whatsapp?days=${d}`}
                className={cn(
                  'rounded-md px-3 py-1.5 font-medium',
                  d === days ? 'bg-slate-900 text-white' : 'text-body hover:bg-gray-50',
                )}
              >
                {pt(`wa.range.${d}`, lang)}
              </Link>
            ))}
          </div>
        }
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <Kpi label={pt('wa.sent', lang)} value={h.sent} />
        <Kpi label={pt('wa.failed', lang)} value={h.failed} />
        <Kpi label={pt('wa.rate', lang)} value={rate(h.sent, h.failed)} />
      </div>

      <Section title={pt('wa.top_errors', lang)} className="mt-6">
        {h.top_errors.length === 0 ? (
          <p className="text-sm text-muted">{pt('wa.no_errors', lang)}</p>
        ) : (
          <ul className="divide-y divide-gray-50 text-sm">
            {h.top_errors.map((e) => (
              <li key={e.message} className="flex items-start justify-between gap-4 py-2">
                <span className="break-all font-mono text-xs text-body">{e.message}</span>
                <span className="shrink-0 font-semibold text-ink">{e.count}</span>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <h2 className="mb-3 mt-8 text-sm font-semibold text-ink">{pt('wa.per_tenant', lang)}</h2>
      <Table
        lang={lang}
        empty={h.per_tenant.length === 0}
        head={[
          pt('wa.col.tenant', lang),
          pt('wa.col.provider', lang),
          pt('wa.col.enabled', lang),
          pt('wa.sent', lang),
          pt('wa.failed', lang),
          pt('wa.rate', lang),
        ]}
      >
        {h.per_tenant.map((r) => (
          <tr key={r.id}>
            <td className={td}>
              <span className="flex items-center gap-2">
                <Link href={`/platform/tenants/${r.id}`} className="font-semibold text-indigo-royal-700 hover:underline">
                  {r.name}
                </Link>
                <TypeBadge type={r.organization_type} lang={lang} />
              </span>
            </td>
            <td className={td}>{r.provider ?? pt('common.none', lang)}</td>
            <td className={td}>
              <OnOff on={r.enabled} lang={lang} />
            </td>
            <td className={`${td} text-right`}>{r.sent}</td>
            <td className={`${td} text-right`}>{r.failed}</td>
            <td className={`${td} text-right`}>{rate(r.sent, r.failed)}</td>
          </tr>
        ))}
      </Table>
    </div>
  );
}
