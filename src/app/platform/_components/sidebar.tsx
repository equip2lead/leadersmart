'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  ArrowLeft,
  Building2,
  History,
  LayoutDashboard,
  LogOut,
  Inbox,
  Wallet,
  Tags,
  MessageSquare,
  ShieldCheck,
  Users,
  type LucideIcon,
} from 'lucide-react';
import { cn } from '@/lib/cn';
import { pt } from '@/lib/platform/i18n';
import type { AppLanguage } from '@/lib/types';

type Item = { href: string; key: string; icon: LucideIcon; ownerOnly?: boolean };

const ITEMS: Item[] = [
  { href: '/platform', key: 'nav.overview', icon: LayoutDashboard },
  { href: '/platform/tenants', key: 'nav.tenants', icon: Building2 },
  { href: '/platform/users', key: 'nav.users', icon: Users },
  { href: '/platform/messages', key: 'nav.messages', icon: Inbox },
  { href: '/platform/billing', key: 'nav.billing', icon: Wallet },
  { href: '/platform/plans', key: 'nav.plans', icon: Tags, ownerOnly: true },
  { href: '/platform/whatsapp', key: 'nav.whatsapp', icon: MessageSquare },
  { href: '/platform/audit', key: 'nav.audit', icon: History },
  { href: '/platform/team', key: 'nav.team', icon: ShieldCheck, ownerOnly: true },
];

export function PlatformSidebar({
  lang,
  isOwner,
  hasTenant,
}: {
  lang: AppLanguage;
  isOwner: boolean;
  hasTenant: boolean;
}) {
  const pathname = usePathname();
  const items = ITEMS.filter((i) => !i.ownerOnly || isOwner);

  return (
    <aside className="flex w-16 shrink-0 flex-col bg-slate-900 text-slate-200 md:w-60">
      <div className="border-b border-slate-800 px-3 py-5 md:px-5">
        <p className="hidden text-sm font-bold text-white md:block">{pt('brand', lang)}</p>
        <p className="mt-1 hidden text-[10px] font-black uppercase tracking-widest text-red-400 md:block">
          {pt('badge', lang)}
        </p>
        <ShieldCheck className="mx-auto h-6 w-6 text-red-400 md:hidden" aria-hidden="true" />
      </div>
      <nav className="flex-1 space-y-1 p-2 md:p-3">
        {items.map((item) => {
          const active =
            item.href === '/platform' ? pathname === '/platform' : pathname.startsWith(item.href);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              title={pt(item.key, lang)}
              className={cn(
                'flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition',
                active ? 'bg-slate-700 text-white' : 'text-slate-300 hover:bg-slate-800 hover:text-white',
              )}
            >
              <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="hidden md:inline">{pt(item.key, lang)}</span>
            </Link>
          );
        })}
      </nav>
      <div className="space-y-1 border-t border-slate-800 p-2 md:p-3">
        {hasTenant && (
          <Link
            href="/dashboard"
            title={pt('nav.back_to_app', lang)}
            className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-slate-300 hover:bg-slate-800 hover:text-white"
          >
            <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="hidden md:inline">{pt('nav.back_to_app', lang)}</span>
          </Link>
        )}
        <form action="/auth/signout" method="POST">
          <button
            type="submit"
            title={pt('nav.signout', lang)}
            className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-slate-300 hover:bg-slate-800 hover:text-white"
          >
            <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="hidden md:inline">{pt('nav.signout', lang)}</span>
          </button>
        </form>
      </div>
    </aside>
  );
}
