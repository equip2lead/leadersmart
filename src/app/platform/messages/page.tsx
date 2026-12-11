import { requirePlatformAdmin } from '@/lib/platform/guard';
import { PAGE_SIZE, platformLang } from '@/lib/platform/queries';
import { createAdminClient } from '@/lib/supabase/admin';
import { pdate, pt } from '@/lib/platform/i18n';
import { cn } from '@/lib/cn';
import { FieldLabel, FilterBar, PHeading, Pager, fieldCls } from '../_components/ui';
import { MessageActions } from './_actions';

export const dynamic = 'force-dynamic';

type Msg = {
  id: string;
  name: string;
  email: string;
  church: string | null;
  phone: string | null;
  topic: string;
  message: string;
  language: string;
  page_url: string | null;
  email_sent: boolean;
  handled: boolean;
  handled_at: string | null;
  created_at: string;
};

export default async function PlatformMessagesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const me = await requirePlatformAdmin('support');
  const sp = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? '';
  const status = one(sp.status) === 'handled' ? 'handled' : one(sp.status) === 'open' ? 'open' : '';
  const pageNum = Number.parseInt(one(sp.page), 10);
  const page = Number.isFinite(pageNum) && pageNum > 0 ? pageNum : 1;

  const admin = createAdminClient();
  let q = admin
    .from('contact_messages')
    .select('id, name, email, church, phone, topic, message, language, page_url, email_sent, handled, handled_at, created_at', {
      count: 'exact',
    })
    .order('created_at', { ascending: false });
  if (status) q = q.eq('handled', status === 'handled');
  const from = (page - 1) * PAGE_SIZE;
  const [lang, res] = await Promise.all([platformLang(me), q.range(from, from + PAGE_SIZE - 1)]);
  if (res.error) throw new Error(`contact_messages: ${res.error.message}`);
  const rows = (res.data ?? []) as Msg[];

  const params: Record<string, string> = status ? { status } : {};

  return (
    <div>
      <PHeading title={pt('messages.title', lang)} subtitle={pt('messages.subtitle', lang)} />

      <FilterBar lang={lang}>
        <FieldLabel label={pt('messages.filter.status', lang)}>
          <select name="status" defaultValue={status} className={fieldCls}>
            <option value="">{pt('common.all', lang)}</option>
            <option value="open">{pt('messages.filter.open', lang)}</option>
            <option value="handled">{pt('messages.filter.handled', lang)}</option>
          </select>
        </FieldLabel>
      </FilterBar>

      {rows.length === 0 ? (
        <p className="rounded-xl border border-gray-100 bg-white p-8 text-center text-sm text-muted shadow-card">
          {pt('common.empty', lang)}
        </p>
      ) : (
        <ul className="space-y-3">
          {rows.map((m) => (
            <li
              key={m.id}
              className={cn(
                'rounded-xl border bg-white p-4 shadow-card sm:p-5',
                m.handled ? 'border-gray-100 opacity-75' : 'border-indigo-royal-100',
              )}
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-semibold text-ink">
                    {m.name}{' '}
                    <a href={`mailto:${m.email}`} className="font-normal text-indigo-royal-700 hover:underline">
                      &lt;{m.email}&gt;
                    </a>
                  </p>
                  <p className="mt-0.5 text-xs text-muted">
                    {pdate(m.created_at, lang, true)} · {pt(`messages.topic.${m.topic}`, lang)} · {m.language.toUpperCase()}
                    {m.church ? ` · ${m.church}` : ''}
                    {m.phone ? ` · ${m.phone}` : ''}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={cn(
                      'rounded-full px-2 py-0.5 text-xs font-semibold',
                      m.email_sent ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700',
                    )}
                  >
                    {pt(m.email_sent ? 'messages.email_sent' : 'messages.email_not_sent', lang)}
                  </span>
                  <span
                    className={cn(
                      'rounded-full px-2 py-0.5 text-xs font-semibold',
                      m.handled ? 'bg-gray-100 text-gray-600' : 'bg-indigo-royal-50 text-indigo-royal-700',
                    )}
                  >
                    {pt(m.handled ? 'messages.filter.handled' : 'messages.filter.open', lang)}
                  </span>
                </div>
              </div>
              <p className="mt-3 whitespace-pre-wrap break-words text-sm text-body">{m.message}</p>
              <div className="mt-3 flex flex-wrap items-center gap-4">
                <a
                  href={`mailto:${m.email}?subject=${encodeURIComponent('Re: LeaderSmart')}`}
                  className="text-xs font-semibold text-indigo-royal-700 hover:underline"
                >
                  {pt('messages.reply', lang)}
                </a>
                <MessageActions lang={lang} id={m.id} handled={m.handled} email={m.email} />
                {m.page_url && <span className="truncate text-[11px] text-muted">{m.page_url}</span>}
              </div>
            </li>
          ))}
        </ul>
      )}

      <Pager basePath="/platform/messages" params={params} page={page} total={res.count ?? 0} pageSize={PAGE_SIZE} lang={lang} />
    </div>
  );
}
