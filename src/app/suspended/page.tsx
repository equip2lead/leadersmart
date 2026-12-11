import { redirect } from 'next/navigation';
import { Flame, Lock } from 'lucide-react';
import { createClient } from '@/lib/supabase/server';
import { pfill, pt } from '@/lib/platform/i18n';

export const dynamic = 'force-dynamic';

// Where getMe() sends every member of a suspended tenant. Bilingual on
// purpose: the person may be locked out before any language preference
// matters, so both languages are shown together.
//
// Deliberately does NOT call getMe() (it would redirect back here). Uses the
// member's own session; RLS lets them read their own church row.
export default async function SuspendedPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/login');

  const { data: member } = await supabase
    .from('users')
    .select('church_id')
    .eq('id', user.id)
    .maybeSingle();
  const { data: church } = member?.church_id
    ? await supabase.from('churches').select('name, status').eq('id', member.church_id).maybeSingle()
    : { data: null };

  // Not (or no longer) suspended: back to the normal router.
  if (!church || church.status !== 'suspended') redirect('/dashboard');

  const name = church.name as string;

  return (
    <main className="flex min-h-screen items-center justify-center bg-gray-50 px-4 py-12">
      <div className="w-full max-w-lg rounded-2xl border border-gray-100 bg-white p-8 text-center shadow-card">
        <Flame className="mx-auto h-8 w-8 text-gold-warm-600" aria-hidden="true" />
        <div className="mx-auto mt-4 flex h-12 w-12 items-center justify-center rounded-full bg-red-50">
          <Lock className="h-6 w-6 text-red-600" aria-hidden="true" />
        </div>

        {(['en', 'fr'] as const).map((lang) => (
          <section key={lang} lang={lang} className="mt-6 first-of-type:mt-4">
            <h1 className="text-xl font-bold text-ink">{pt('suspended.title', lang)}</h1>
            <p className="mt-2 text-sm text-body">{pfill('suspended.body', lang, { name })}</p>
          </section>
        ))}

        <div className="mt-8 flex flex-col gap-2 sm:flex-row sm:justify-center">
          <a href="https://leadersmart.app/contact" className="btn-primary">
            {pt('suspended.contact', 'en')} · {pt('suspended.contact', 'fr')}
          </a>
          <form action="/auth/signout" method="POST">
            <button type="submit" className="btn-secondary w-full">
              {pt('suspended.signout', 'en')} · {pt('suspended.signout', 'fr')}
            </button>
          </form>
        </div>
      </div>
    </main>
  );
}
