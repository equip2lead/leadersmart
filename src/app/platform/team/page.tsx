import { requirePlatformAdmin } from '@/lib/platform/guard';
import { loadTeam, platformLang } from '@/lib/platform/queries';
import { pdate, pt } from '@/lib/platform/i18n';
import { PHeading, Section, Table, td } from '../_components/ui';
import { AddAdminForm, MemberActions } from './_forms';

export const dynamic = 'force-dynamic';

// Owner only: support admins get the same 404 as everyone else.
export default async function PlatformTeamPage() {
  const me = await requirePlatformAdmin('owner');
  const [lang, team] = await Promise.all([platformLang(me), loadTeam()]);

  return (
    <div>
      <PHeading title={pt('team.title', lang)} subtitle={pt('team.subtitle', lang)} />

      <Table
        lang={lang}
        empty={team.length === 0}
        head={[pt('team.col.email', lang), pt('team.col.role', lang), pt('team.col.added', lang), pt('team.col.actions', lang)]}
      >
        {team.map((m) => {
          const self = m.user_id === me.userId;
          return (
            <tr key={m.user_id}>
              <td className={td}>
                <span className="font-medium text-ink">{m.email ?? m.user_id}</span>
                {self && <span className="ml-2 text-xs text-muted">({pt('team.you', lang)})</span>}
              </td>
              <td className={td}>{pt(`role.${m.role}`, lang)}</td>
              <td className={td}>{pdate(m.created_at, lang)}</td>
              <td className={td}>
                {/* Your own row has no controls: you cannot demote or remove yourself. */}
                {!self && <MemberActions lang={lang} userId={m.user_id} email={m.email ?? m.user_id} role={m.role} />}
              </td>
            </tr>
          );
        })}
      </Table>

      <Section title={pt('team.add', lang)} className="mt-6 max-w-xl">
        <AddAdminForm lang={lang} />
      </Section>
    </div>
  );
}
