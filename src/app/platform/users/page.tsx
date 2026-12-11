import Link from 'next/link';
import { requirePlatformAdmin } from '@/lib/platform/guard';
import { USER_SEARCH_LIMIT, isBanned, platformLang, searchUsers } from '@/lib/platform/queries';
import { pdate, pfill, pt } from '@/lib/platform/i18n';
import { t } from '@/lib/i18n';
import { FieldLabel, FilterBar, PHeading, Table, TypeBadge, fieldCls, td } from '../_components/ui';
import { UserActions } from './_actions';

export const dynamic = 'force-dynamic';

export default async function PlatformUsersPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const me = await requirePlatformAdmin('support');
  const sp = await searchParams;
  const q = (Array.isArray(sp.q) ? sp.q[0] : sp.q ?? '').trim().slice(0, 100);
  const [lang, rows] = await Promise.all([platformLang(me), searchUsers(q)]);

  return (
    <div>
      <PHeading title={pt('users.title', lang)} subtitle={pt('users.subtitle', lang)} />

      <FilterBar lang={lang}>
        <FieldLabel label={pt('common.search', lang)}>
          <input
            name="q"
            defaultValue={q}
            placeholder={pt('users.search_placeholder', lang)}
            className={`${fieldCls} w-80`}
            minLength={2}
          />
        </FieldLabel>
      </FilterBar>

      {q.length < 2 ? (
        <p className="text-sm text-muted">{pt('users.prompt', lang)}</p>
      ) : (
        <>
          {rows.length >= USER_SEARCH_LIMIT && (
            <p className="mb-3 text-xs text-amber-700">{pfill('users.too_many', lang, { n: USER_SEARCH_LIMIT })}</p>
          )}
          <Table
            lang={lang}
            empty={rows.length === 0}
            head={[
              pt('users.col.email', lang),
              pt('users.col.name', lang),
              pt('users.col.tenant', lang),
              pt('users.col.created', lang),
              pt('users.col.last_sign_in', lang),
              pt('users.col.confirmed', lang),
              pt('users.col.actions', lang),
            ]}
          >
            {rows.map((u) => {
              const banned = isBanned(u);
              return (
                <tr key={u.user_id} className="align-top">
                  <td className={td}>
                    <span className="font-medium text-ink">{u.email ?? pt('common.none', lang)}</span>
                    <div className="mt-1 flex flex-wrap gap-1">
                      {u.is_platform_admin && (
                        <span className="rounded bg-red-50 px-1.5 py-0.5 text-[10px] font-bold uppercase text-red-700">
                          {pt('users.platform_admin', lang)}
                        </span>
                      )}
                      {banned && (
                        <span className="rounded bg-gray-900 px-1.5 py-0.5 text-[10px] font-bold uppercase text-white">
                          {pt('users.disabled', lang)}
                        </span>
                      )}
                    </div>
                  </td>
                  <td className={td}>{u.full_name ?? pt('common.none', lang)}</td>
                  <td className={td}>
                    {u.church_id ? (
                      <span className="flex items-center gap-2">
                        <Link href={`/platform/tenants/${u.church_id}`} className="text-indigo-royal-700 hover:underline">
                          {u.church_name}
                        </Link>
                        <TypeBadge type={u.church_type} lang={lang} />
                        <span className="text-xs text-muted">{u.tenant_role ? t(`role.${u.tenant_role}`, lang) : ''}</span>
                      </span>
                    ) : (
                      <span className="text-muted">{pt('users.no_tenant', lang)}</span>
                    )}
                  </td>
                  <td className={td}>{pdate(u.created_at, lang)}</td>
                  <td className={td}>{pdate(u.last_sign_in_at, lang, true)}</td>
                  <td className={td}>{pt(u.email_confirmed_at ? 'common.yes' : 'common.no', lang)}</td>
                  <td className={td}>
                    {/* No actions on platform staff, from anyone. */}
                    {!u.is_platform_admin && u.email && (
                      <UserActions
                        lang={lang}
                        userId={u.user_id}
                        email={u.email}
                        banned={banned}
                        canBan={me.role === 'owner'}
                      />
                    )}
                  </td>
                </tr>
              );
            })}
          </Table>
        </>
      )}
    </div>
  );
}
