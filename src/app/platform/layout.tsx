import type { Metadata } from 'next';
import { requirePlatformAdmin } from '@/lib/platform/guard';
import { hasTenant, platformLang } from '@/lib/platform/queries';
import { pfill, pt } from '@/lib/platform/i18n';
import { LangToggle } from '@/app/_landing/lang-toggle';
import { PlatformSidebar } from './_components/sidebar';
import { ToastHost } from './_components/toast-host';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'LeaderSmart Platform',
  robots: { index: false, follow: false },
};

// Shell for the cross-tenant operator area. Deliberately not AppShell: no
// tenant name, no tenant navigation, and a loud badge so it is never mistaken
// for a church dashboard.
//
// The guard here is the first of several, not the only one: every page and
// every server action under /platform calls requirePlatformAdmin /
// assertPlatformAdmin itself.
export default async function PlatformLayout({ children }: { children: React.ReactNode }) {
  const me = await requirePlatformAdmin('support');
  const [lang, tenant] = await Promise.all([platformLang(me), hasTenant(me.userId)]);

  return (
    <div className="flex min-h-screen bg-slate-50">
      <PlatformSidebar lang={lang} isOwner={me.role === 'owner'} hasTenant={tenant} />
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex flex-wrap items-center gap-3 border-b border-slate-800 bg-slate-900 px-4 py-3 text-white">
          <span className="rounded bg-red-600 px-2 py-0.5 text-[11px] font-black tracking-widest">
            {pt('badge', lang)}
          </span>
          <span className="hidden truncate text-xs text-slate-300 sm:inline">
            {pfill('signed_in_as', lang, { email: me.email, role: pt(`role.${me.role}`, lang) })}
          </span>
          <div className="ml-auto">
            <LangToggle current={lang} />
          </div>
        </header>
        <main className="flex-1 overflow-x-hidden px-4 py-6 sm:px-8">{children}</main>
        <ToastHost />
      </div>
    </div>
  );
}
