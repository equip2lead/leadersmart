'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Flame,
  LayoutDashboard,
  ClipboardCheck,
  CalendarCheck,
  FileText,
  Star,
  Users,
  CalendarDays,
  Calendar,
  Repeat,
  Baby,
  Settings,
  LogOut,
  UserCog,
  Building2,
  Clock,
  Globe,
  Sparkles,
  Monitor,
  CreditCard,
  ArrowRightLeft,
  AlertTriangle,
  History,
  BarChart3,
  MessageSquareQuote,
  MessageSquare,
  ShieldCheck,
  Lock,
  type LucideIcon,
} from 'lucide-react';
import { cn } from '@/lib/cn';
import { Wordmark } from './wordmark';
import { t } from '@/lib/i18n';
import { canReviewAssignments, isAdmin, isLeader, isOwner } from '@/lib/roles';
import { getVocab } from '@/lib/vocabulary';
import type { AppLanguage, OrganizationType, UserRole } from '@/lib/types';
import type { Feature } from '@/lib/billing/plans';

// Sections that belong to a paid plan. A locked link still navigates — the
// page shows the upgrade panel — but carries a padlock so nobody is surprised.
const HREF_FEATURE: Array<[string, Feature]> = [
  ['/admin/branches', 'branches'],
  ['/admin/leaders', 'leader_development'],
  ['/admin/whatsapp', 'whatsapp'],
  ['/pastor/monthly-report', 'monthly_reports'],
  ['/kids', 'childrens_ministry'],
  ['/kiosk', 'childrens_ministry'],
];
function featureFor(href: string): Feature | null {
  const hit = HREF_FEATURE.find(([p]) => href === p || href.startsWith(`${p}/`));
  return hit ? hit[1] : null;
}

type NavItem = {
  href: string;
  icon: LucideIcon;
  /** Static entries carry a key; vocabulary-driven ones a resolved label. */
  labelKey?: string;
  label?: string;
  /** Rendered as a pill after the label when greater than zero. Zero and
      undefined both render nothing — "Reviews (0)" is noise, not news. */
  badge?: number;
};
type NavSection = { titleKey: string; items: NavItem[] };

// Admin nav — 5 grouped sections. Both Owner and Admin Pastor see all
// of them; the Owner Tools section below is layered on top for Owner
// only. Legacy 'senior_pastor' + 'admin' also route here.
function adminSections(
  orgType: OrganizationType,
  lang: AppLanguage,
  role: UserRole,
  pendingReviews: number,
  rotationEnabled: boolean,
): NavSection[] {
  const v = getVocab(orgType, lang);
  // Service times are church-only: ministries don't run a weekly service
  // schedule, so the link is omitted rather than shown and refused. The
  // page guards independently — a hidden link is not access control.
  const isChurch = orgType === 'church';
  return [
  {
    titleKey: v.showPom ? 'nav.section.overview' : 'nav.section.ministryOverview',
    items: [
      { href: '/admin', labelKey: 'nav.dashboard', icon: LayoutDashboard },
      // No Pastor of the Month means no assignments to manage, so the
      // link is omitted for ministries rather than relabelled.
      ...(v.showPom
        ? [{ href: '/admin/assignments', label: v.pastorAssignments, icon: Star }]
        : []),
      { href: '/admin/departments', label: v.departments, icon: Building2 },
      ...(isChurch
        ? [{ href: '/settings/services', labelKey: 'nav.serviceTimes', icon: Clock }]
        : []),
      { href: '/admin/users', labelKey: 'nav.users', icon: UserCog },
      // Events sits between Users and Leaders and is universal: both a church
      // and a ministry execute events, and only the type list differs (see
      // eventTypesFor). Ungated beyond the admin sidebar itself — reading the
      // list is a whole-church right, so anyone who sees this nav sees the page.
      { href: '/admin/events', labelKey: 'events.sidebar_link', icon: Calendar },

      // Branches are a ministry concept (Q5a) — churches see no link and
      // the page redirects them.
      // Branches stay ministry-only; the leader pipeline is available to
      // both org types, so it sits outside the branch.
      ...(isChurch
        ? []
        : [{ href: '/admin/branches', labelKey: 'nav.branches', icon: Globe }]),
      { href: '/admin/leaders', labelKey: 'leaders.sidebar_link', icon: Sparkles },
      // Reviews sits between Leaders and Reports & Analytics, and is
      // universal — a ministry mentors its leaders exactly as a church does.
      // Gated on REVIEW_ROLES rather than isAdmin so the link matches the
      // page's own guard, and a legacy admin is not offered a door that
      // refuses them.
      ...(canReviewAssignments(role)
        ? [
            {
              href: '/admin/leaders/submissions',
              labelKey: 'submissions.sidebar_link',
              icon: MessageSquareQuote,
              badge: pendingReviews,
            },
          ]
        : []),
      { href: '/admin/analytics', labelKey: 'nav.reportsAnalytics', icon: BarChart3 },
    ],
  },
  // Rotation is church-only AND opt-in, both already folded into
  // rotationEnabled by canUseRotation() upstream — so the section cannot drift
  // from what /admin/rotation's guard enforces. It is a section rather than a
  // single link because Phase 2 adds Schedule and Plan year beneath it.
  ...(rotationEnabled
    ? [
        {
          titleKey: 'rotation.admin.sidebar_section',
          items: [
            {
              href: '/admin/rotation/volunteers',
              labelKey: 'rotation.admin.nav_volunteers',
              icon: Repeat,
            },
            {
              href: '/admin/rotation/schedule',
              labelKey: 'rotation.admin.nav_schedule',
              icon: CalendarDays,
            },
            {
              href: '/admin/rotation/plan-year',
              labelKey: 'rotation.admin.nav_plan_year',
              icon: CalendarCheck,
            },
          ],
        },
      ]
    : []),
  {
    titleKey: v.showPom ? 'nav.section.pastor' : 'nav.section.leaderWorkflow',
    items: [
      { href: '/pastor/sunday-checklist', label: v.weeklyChecklist, icon: ClipboardCheck },
      { href: '/pastor/weekly-plan', labelKey: 'nav.plan', icon: CalendarCheck },
      { href: '/pastor/monthly-report', labelKey: 'nav.report', icon: FileText },
      { href: '/pastor/evaluations', labelKey: 'nav.evaluations', icon: Star },
    ],
  },
  {
    titleKey: 'nav.section.department',
    items: [
      { href: '/admin/schedules', labelKey: 'nav.allSchedules', icon: CalendarDays },
      { href: '/admin/attendance', labelKey: 'nav.allAttendance', icon: ClipboardCheck },
      { href: '/admin/weekly-reports', labelKey: 'nav.allReports', icon: FileText },
    ],
  },
  {
    titleKey: 'nav.section.kids',
    items: [
      { href: '/kids/manage', labelKey: 'nav.kids', icon: Baby },
      { href: '/kiosk', labelKey: 'nav.kiosk', icon: Monitor },
    ],
  },
  {
    titleKey: 'nav.section.settings',
    items: [
      { href: '/settings', labelKey: 'nav.settings', icon: Settings },
      // Owners reach Billing from Owner Tools; admin pastors may manage it too.
      ...(role === 'admin_pastor'
        ? [{ href: '/settings/billing', labelKey: 'nav.owner.billing', icon: CreditCard }]
        : []),
      // Gated on REVIEW_ROLES to match the table's own SELECT policy
      // (has_admin_rights). Deliberately wider than the credentials in
      // Settings, which are owner-only: seeing whether a message landed is not
      // the same trust as holding the token that sent it.
      ...(canReviewAssignments(role)
        ? [
            {
              href: '/admin/whatsapp',
              labelKey: 'whatsapp.log.sidebar_link',
              icon: MessageSquare,
            },
          ]
        : []),
    ],
  },
  ];
}

// Pastor-of-the-Month sidebar. Historically a flat list; regrouped in
// v2 Phase 2 to match ADMIN_SECTIONS' visual structure (uppercase small
// label, then indented links). Structure:
//   My Workflow: Sunday Checklist, Weekly Plan, Monthly Report
//   My Growth:   Evaluations
//   Settings:    My Account
const PASTOR_SECTIONS: NavSection[] = [
  {
    titleKey: 'nav.section.myWorkflow',
    items: [
      { href: '/pastor/sunday-checklist', labelKey: 'nav.sunday', icon: ClipboardCheck },
      { href: '/pastor/weekly-plan', labelKey: 'nav.plan', icon: CalendarCheck },
      { href: '/pastor/monthly-report', labelKey: 'nav.report', icon: FileText },
    ],
  },
  {
    titleKey: 'nav.section.myGrowth',
    items: [
      { href: '/pastor/evaluations', labelKey: 'nav.evaluations', icon: Star },
    ],
  },
  {
    titleKey: 'nav.section.settings',
    items: [
      { href: '/settings', labelKey: 'nav.myAccount', icon: Settings },
    ],
  },
];

// Department Head sidebar — same regrouping treatment.
// Structure:
//   My Department: Dashboard, Team, Schedule, Attendance
//   Reports:       Weekly Report
//   Settings:      My Account
const LEADER_SECTIONS: NavSection[] = [
  {
    titleKey: 'nav.section.myDepartment',
    items: [
      { href: '/leader', labelKey: 'nav.dashboard', icon: LayoutDashboard },
      { href: '/leader/team', labelKey: 'nav.team', icon: Users },
      { href: '/leader/schedules', labelKey: 'nav.schedules', icon: CalendarDays },
      { href: '/leader/attendance', labelKey: 'nav.attendance', icon: ClipboardCheck },
    ],
  },
  {
    titleKey: 'nav.section.reports',
    items: [
      { href: '/leader/report', labelKey: 'nav.weeklyReport', icon: FileText },
    ],
  },
  {
    titleKey: 'nav.section.settings',
    items: [
      { href: '/settings', labelKey: 'nav.myAccount', icon: Settings },
    ],
  },
];

// Owner-only tools rendered as a separate labelled section under the
// admin sections. Pages are Phase 3 stubs (billing/transfer/danger)
// plus the working audit log.
const OWNER_TOOLS: NavItem[] = [
  { href: '/admin/audit-log', labelKey: 'nav.owner.auditLog', icon: History },
  { href: '/settings/billing', labelKey: 'nav.owner.billing', icon: CreditCard },
  { href: '/settings/transfer-ownership', labelKey: 'nav.owner.transfer', icon: ArrowRightLeft },
  { href: '/settings/danger', labelKey: 'nav.owner.danger', icon: AlertTriangle },
];

function NavList({
  items,
  pathname,
  lang,
  locked = [],
}: {
  items: NavItem[];
  pathname: string;
  lang: AppLanguage;
  locked?: Feature[];
}) {
  // A plain prefix test lights up every ancestor: on
  // /admin/leaders/submissions both "Leaders" and "Reviews" would match.
  // Only the most specific match in this list wins, so a nested section link
  // takes the highlight from the parent it lives under.
  const matchLength = (href: string) =>
    pathname === href || (href !== '/' && pathname.startsWith(`${href}/`))
      ? href.length
      : -1;
  const best = Math.max(-1, ...items.map((i) => matchLength(i.href)));

  return (
    <ul className="space-y-1">
      {items.map((item) => {
        const active = best > -1 && matchLength(item.href) === best;
        const Icon = item.icon;
        const label = item.label ?? (item.labelKey ? t(item.labelKey, lang) : '');
        return (
          <li key={item.href}>
            <Link
              href={item.href}
              className={cn(
                'flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition',
                active
                  ? 'bg-indigo-royal-50 text-indigo-royal-700'
                  : 'text-body hover:bg-gray-50 hover:text-ink',
              )}
            >
              <Icon className="h-4 w-4" aria-hidden="true" />
              {label}
              {(() => {
                const f = featureFor(item.href);
                return f && locked.includes(f) ? (
                  <Lock
                    className="ml-auto h-3.5 w-3.5 text-gold-warm-700"
                    aria-label={t('billing.locked.badge', lang)}
                  />
                ) : null;
              })()}
              {item.badge != null && item.badge > 0 && (
                <span
                  className="ml-auto rounded-full bg-gold-warm-100 px-1.5 py-0.5 text-[10px] font-bold text-gold-warm-700"
                  title={t('submissions.pending_badge_title', lang).replace(
                    '{count}',
                    String(item.badge),
                  )}
                >
                  {t('submissions.pending_badge', lang).replace(
                    '{count}',
                    String(item.badge),
                  )}
                </span>
              )}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * A section label, with 16px of air above it unless it is flush.
 *
 * `flush` is an explicit prop rather than Tailwind's `first:` utility, which
 * was the bug: each section is wrapped in its own <div>, so the header is
 * always that div's first child and `first:mt-0` matched every one of them —
 * cancelling the separation on all six sections instead of just the top one.
 *
 * It also has to be a decision the caller makes, not a position the CSS can
 * infer. Owner Tools is flush for a different reason than the first section:
 * its wrapper already carries mt-6 and a border, so adding the header's own
 * margin would double the gap. Only the callsite knows that.
 */
function SectionHeader({
  title,
  flush = false,
}: {
  title: string;
  flush?: boolean;
}) {
  return (
    <p
      className={cn(
        'mb-2 px-3 text-[10px] font-semibold uppercase tracking-wider text-muted',
        !flush && 'mt-4',
      )}
    >
      {title}
    </p>
  );
}

export function Sidebar({
  role,
  userName,
  churchName,
  lang,
  orgType,
  pendingReviews = 0,
  rotationEnabled = false,
  showPlatformLink = false,
  lockedFeatures = [],
}: {
  role: UserRole;
  userName: string;
  churchName: string;
  lang: AppLanguage;
  orgType: OrganizationType;
  /** Already the AND of org type and opt-in — see canUseRotation(). */
  rotationEnabled?: boolean;
  /** Assignment responses awaiting this church's review. Counted by the
      shell, not here — the sidebar is a client component and cannot query. */
  pendingReviews?: number;
  /** LeaderSmart staff only. Computed server-side by the shell. */
  showPlatformLink?: boolean;
  /** Plan features this church does not have (padlocks). */
  lockedFeatures?: Feature[];
}) {
  const pathname = usePathname();
  const showOwnerTools = isOwner(role);
  const showAdminSidebar = isAdmin(role); // Owner + admin_pastor + legacy admins
  const showLeaderSidebar = !showAdminSidebar && isLeader(role);
  // Legacy accounts still on role='pastor' (never invited via the
  // current model) fall through to the pastor-only sidebar.

  return (
    <aside className="hidden w-64 shrink-0 flex-col border-r border-gray-100 bg-white md:flex">
      <div className="flex items-center gap-2 border-b border-gray-100 px-6 py-5">
        <Flame className="h-6 w-6 text-gold-warm-600" aria-hidden="true" />
        <Wordmark size="sm" />
      </div>

      <div className="border-b border-gray-100 px-6 py-4">
        <p className="truncate text-sm font-semibold text-ink">{churchName}</p>
        <div className="flex items-center gap-2">
          <p className="truncate text-xs text-muted">{userName}</p>
          {showOwnerTools && (
            <span
              className="inline-flex shrink-0 items-center rounded-full bg-gold-warm-100 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-gold-warm-700"
              title={t('nav.owner.badgeTitle', lang)}
            >
              {t('nav.owner.badge', lang)}
            </span>
          )}
        </div>
      </div>

      <nav className="flex-1 overflow-y-auto p-3">
        {showAdminSidebar ? (
          <>
            {adminSections(orgType, lang, role, pendingReviews, rotationEnabled).map((section, i) => (
              <div key={section.titleKey}>
                <SectionHeader title={t(section.titleKey, lang)} flush={i === 0} />
                <NavList items={section.items} pathname={pathname} lang={lang} locked={lockedFeatures} />
              </div>
            ))}
            {showOwnerTools && (
              <div className="mt-6 border-t border-gray-100 pt-4">
                <SectionHeader title={t('nav.owner.section', lang)} flush />
                <NavList items={OWNER_TOOLS} pathname={pathname} lang={lang} locked={lockedFeatures} />
              </div>
            )}
          </>
        ) : showLeaderSidebar ? (
          <>
            {LEADER_SECTIONS.map((section, i) => (
              <div key={section.titleKey}>
                <SectionHeader title={t(section.titleKey, lang)} flush={i === 0} />
                <NavList items={section.items} pathname={pathname} lang={lang} locked={lockedFeatures} />
              </div>
            ))}
          </>
        ) : (
          <>
            {PASTOR_SECTIONS.map((section, i) => (
              <div key={section.titleKey}>
                <SectionHeader title={t(section.titleKey, lang)} flush={i === 0} />
                <NavList items={section.items} pathname={pathname} lang={lang} locked={lockedFeatures} />
              </div>
            ))}
          </>
        )}
      </nav>

      <div className="border-t border-gray-100 p-3">
        {showPlatformLink && (
          <Link
            href="/platform"
            className="mb-1 flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-semibold text-red-700 hover:bg-red-50"
          >
            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            {t('nav.platformAdmin', lang)}
          </Link>
        )}
        <form action="/auth/signout" method="POST">
          <button
            type="submit"
            className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-body hover:bg-gray-50 hover:text-ink"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            {t('nav.signout', lang)}
          </button>
        </form>
      </div>
    </aside>
  );
}
