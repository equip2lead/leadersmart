import Link from 'next/link';
import { requirePlatformAdmin } from '@/lib/platform/guard';
import { PAGE_SIZE, loadAudit, platformLang } from '@/lib/platform/queries';
import { PLATFORM_ACTIONS } from '@/lib/platform/audit';
import { pdate, pt } from '@/lib/platform/i18n';
import { FieldLabel, FilterBar, PHeading, Pager, Table, fieldCls, td } from '../_components/ui';

export const dynamic = 'force-dynamic';

// Read-only for every platform role. There is no edit or delete path in the
// app, and the table itself refuses UPDATE/DELETE/TRUNCATE (trigger).
export default async function PlatformAuditPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const me = await requirePlatformAdmin('support');
  const sp = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? '';
  const actionRaw = one(sp.action);
  const action = (PLATFORM_ACTIONS as readonly string[]).includes(actionRaw) ? actionRaw : '';
  const actor = one(sp.actor).trim().slice(0, 100);
  const pageNum = Number.parseInt(one(sp.page), 10);
  const page = Number.isFinite(pageNum) && pageNum > 0 ? pageNum : 1;

  const [lang, { rows, total }] = await Promise.all([platformLang(me), loadAudit({ action, actor, page })]);

  const params: Record<string, string> = {};
  if (action) params.action = action;
  if (actor) params.actor = actor;

  return (
    <div>
      <PHeading title={pt('audit.title', lang)} subtitle={pt('audit.subtitle', lang)} />

      <FilterBar lang={lang}>
        <FieldLabel label={pt('audit.filter.action', lang)}>
          <select name="action" defaultValue={action} className={fieldCls}>
            <option value="">{pt('common.all', lang)}</option>
            {PLATFORM_ACTIONS.map((a) => (
              <option key={a} value={a}>
                {pt(`audit.action.${a}`, lang)}
              </option>
            ))}
          </select>
        </FieldLabel>
        <FieldLabel label={pt('audit.filter.actor', lang)}>
          <input name="actor" defaultValue={actor} className={`${fieldCls} w-64`} />
        </FieldLabel>
      </FilterBar>

      <Table
        lang={lang}
        empty={rows.length === 0}
        head={[
          pt('audit.col.time', lang),
          pt('audit.col.actor', lang),
          pt('audit.col.action', lang),
          pt('audit.col.target', lang),
          pt('audit.col.details', lang),
        ]}
      >
        {rows.map((r) => {
          const { reason, ...rest } = (r.details ?? {}) as Record<string, unknown>;
          const restText = Object.keys(rest).length ? JSON.stringify(rest) : '';
          return (
            <tr key={r.id} className="align-top">
              <td className={td}>{pdate(r.created_at, lang, true)}</td>
              <td className={td}>{r.actor_email}</td>
              <td className={td}>
                <span className="font-medium text-ink">{pt(`audit.action.${r.action}`, lang)}</span>
                <span className="block font-mono text-[10px] text-muted">{r.action}</span>
              </td>
              <td className={td}>
                {r.target_type === 'tenant' && r.target_id ? (
                  <Link href={`/platform/tenants/${r.target_id}`} className="text-indigo-royal-700 hover:underline">
                    {r.target_label}
                  </Link>
                ) : (
                  r.target_label ?? pt('common.none', lang)
                )}
                <span className="block text-[10px] text-muted">{r.target_type}</span>
              </td>
              <td className="max-w-md px-4 py-2.5 text-body">
                {typeof reason === 'string' && <p className="whitespace-pre-wrap">{reason}</p>}
                {restText && <p className="mt-1 break-all font-mono text-[10px] text-muted">{restText}</p>}
              </td>
            </tr>
          );
        })}
      </Table>

      <Pager basePath="/platform/audit" params={params} page={page} total={total} pageSize={PAGE_SIZE} lang={lang} />
    </div>
  );
}
