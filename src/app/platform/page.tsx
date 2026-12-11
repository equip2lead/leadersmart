import Link from 'next/link';
import { AlertTriangle, MessageSquareWarning, Sprout } from 'lucide-react';
import { requirePlatformAdmin } from '@/lib/platform/guard';
import { loadOverview, platformLang } from '@/lib/platform/queries';
import { pdate, pfill, pt } from '@/lib/platform/i18n';
import type { AppLanguage } from '@/lib/types';
import { Kpi, PHeading, Section } from './_components/ui';

export const dynamic = 'force-dynamic';

export default async function PlatformOverviewPage() {
  const me = await requirePlatformAdmin('support');
  const [lang, o] = await Promise.all([platformLang(me), loadOverview()]);
  const vs = (prev: number) => pfill('common.vs_prev', lang, { prev });

  return (
    <div>
      <PHeading title={pt('overview.title', lang)} subtitle={pt('overview.subtitle', lang)} />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi
          href="/platform/tenants"
          label={pt('kpi.tenants', lang)}
          value={o.tenants_total}
          lines={[
            pfill('kpi.tenants_split', lang, { church: o.tenants_church, ministry: o.tenants_ministry }),
            pfill('kpi.tenants_new', lang, { d7: o.tenants_new_7d, d30: o.tenants_new_30d }),
            vs(o.tenants_new_prev_30d),
            pfill('kpi.tenants_suspended', lang, { n: o.tenants_suspended }),
          ]}
        />
        <Kpi
          href="/platform/users"
          label={pt('kpi.users', lang)}
          value={o.users_total}
          lines={[
            pfill('kpi.users_active', lang, { d7: o.users_active_7d, d30: o.users_active_30d }),
            pfill('kpi.users_new', lang, { n: o.users_new_30d }),
            vs(o.users_new_prev_30d),
          ]}
        />
        <Kpi
          label={pt('kpi.volunteers', lang)}
          value={o.volunteers_total}
          lines={[pfill('kpi.volunteers_new', lang, { n: o.volunteers_new_30d })]}
        />
        <Kpi
          label={pt('kpi.schedules', lang)}
          value={o.schedules_published_30d}
          lines={[vs(o.schedules_published_prev_30d)]}
        />
        <Kpi
          label={pt('kpi.leaders', lang)}
          value={o.leaders_in_pipeline}
          lines={[pfill('kpi.submissions_pending', lang, { n: o.submissions_pending })]}
        />
        <Kpi label={pt('kpi.events', lang)} value={o.events_30d} lines={[vs(o.events_prev_30d)]} />
        <Kpi
          label={pt('kpi.branch_reports', lang)}
          value={o.branch_reports_submitted_30d}
          lines={[
            pfill('kpi.branch_reports_detail', lang, {
              submitted: o.branch_reports_submitted_30d,
              approved: o.branch_reports_approved_30d,
            }),
          ]}
        />
        <Kpi
          href="/platform/whatsapp"
          label={pt('kpi.whatsapp', lang)}
          value={pfill('kpi.whatsapp_sent', lang, { n: o.whatsapp_sent_30d })}
          lines={[
            pfill('kpi.whatsapp_detail', lang, {
              enabled: o.whatsapp_tenants_enabled,
              failed: o.whatsapp_failed_30d,
            }),
          ]}
        />
      </div>

      <div className="mt-6 grid gap-4 lg:grid-cols-5">
        <Section title={pt('chart.signups', lang)} className="lg:col-span-3">
          <p className="-mt-2 mb-3 text-xs text-muted">{pt('chart.signups_sub', lang)}</p>
          <SignupChart weeks={o.signups_by_week} lang={lang} />
        </Section>

        <Section title={pt('attention.title', lang)} className="lg:col-span-2">
          {o.attention_whatsapp.length === 0 && o.attention_stalled.length === 0 ? (
            <p className="text-sm text-muted">{pt('attention.none', lang)}</p>
          ) : (
            <ul className="space-y-2">
              {o.attention_whatsapp.map((a) => {
                const total = a.sent + a.failed;
                return (
                  <li key={`wa-${a.id}`}>
                    <Link
                      href={`/platform/tenants/${a.id}`}
                      className="flex items-start gap-3 rounded-lg border border-red-100 bg-red-50 px-3 py-2 hover:bg-red-100"
                    >
                      <MessageSquareWarning className="mt-0.5 h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
                      <span className="min-w-0 text-sm">
                        <span className="block font-semibold text-ink">{a.name}</span>
                        <span className="block text-xs text-body">
                          {pfill('attention.whatsapp', lang, {
                            rate: total ? Math.round((a.failed / total) * 100) : 0,
                            failed: a.failed,
                            total,
                          })}
                        </span>
                      </span>
                    </Link>
                  </li>
                );
              })}
              {o.attention_stalled.map((a) => (
                <li key={`st-${a.id}`}>
                  <Link
                    href={`/platform/tenants/${a.id}`}
                    className="flex items-start gap-3 rounded-lg border border-amber-100 bg-amber-50 px-3 py-2 hover:bg-amber-100"
                  >
                    <Sprout className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
                    <span className="min-w-0 text-sm">
                      <span className="block font-semibold text-ink">{a.name}</span>
                      <span className="block text-xs text-body">
                        {pfill('attention.stalled', lang, { date: pdate(a.created_at, lang) })}
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {o.tenants_suspended > 0 && (
            <p className="mt-3 flex items-center gap-2 text-xs text-red-700">
              <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
              {pfill('kpi.tenants_suspended', lang, { n: o.tenants_suspended })}
            </p>
          )}
        </Section>
      </div>
    </div>
  );
}

/** Plain SVG bars. No client JS; the <title> on each bar is the tooltip. */
function SignupChart({ weeks, lang }: { weeks: Array<{ week: string; count: number }>; lang: AppLanguage }) {
  const W = 600;
  const H = 180;
  const padL = 28;
  const padB = 24;
  const max = Math.max(1, ...weeks.map((w) => w.count));
  const slot = (W - padL) / Math.max(1, weeks.length);
  const barW = Math.max(4, slot * 0.6);
  const y = (n: number) => (H - padB) - (n / max) * (H - padB - 10);

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-48 w-full" role="img" aria-label={pt('chart.signups', lang)}>
      <line x1={padL} x2={W} y1={H - padB} y2={H - padB} className="stroke-gray-200" />
      <text x={padL - 6} y={y(max) + 4} textAnchor="end" className="fill-gray-400 text-[10px]">
        {max}
      </text>
      <text x={padL - 6} y={H - padB} textAnchor="end" className="fill-gray-400 text-[10px]">
        0
      </text>
      {weeks.map((w, i) => {
        const x = padL + i * slot + (slot - barW) / 2;
        const top = y(w.count);
        const label = new Date(`${w.week}T00:00:00Z`).toLocaleDateString(lang === 'fr' ? 'fr-FR' : 'en-GB', {
          day: 'numeric',
          month: 'short',
          timeZone: 'UTC',
        });
        return (
          <g key={w.week}>
            <rect
              x={x}
              y={top}
              width={barW}
              height={Math.max(0, H - padB - top)}
              rx={3}
              className="fill-indigo-royal-600"
            >
              <title>{pfill('chart.week_of', lang, { date: label, n: w.count })}</title>
            </rect>
            {i % 2 === 0 && (
              <text x={x + barW / 2} y={H - 8} textAnchor="middle" className="fill-gray-400 text-[10px]">
                {label}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}
