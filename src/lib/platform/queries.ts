import 'server-only';

import { createAdminClient } from '@/lib/supabase/admin';
import { langFor } from '@/lib/lang-cookie';
import type { AppLanguage } from '@/lib/types';
import type { PlatformAdmin } from './guard';

// Read models for /platform. Every function here uses the service role and so
// bypasses tenant RLS: callers MUST have passed requirePlatformAdmin first.
// Each returns exactly the fields its page renders — in particular, nothing
// in this file ever selects church_whatsapp_config's token or instance id.

export const PAGE_SIZE = 50;

/** Interface language: the language cookie, then the admin's own profile row
    if they belong to a tenant, then EN. */
export async function platformLang(me: PlatformAdmin): Promise<AppLanguage> {
  const admin = createAdminClient();
  const { data } = await admin
    .from('users')
    .select('preferred_language')
    .eq('id', me.userId)
    .maybeSingle();
  return langFor((data?.preferred_language as AppLanguage | undefined) ?? null);
}

/** True when the admin also has a tenant membership (for the "back" link). */
export async function hasTenant(userId: string): Promise<boolean> {
  const admin = createAdminClient();
  const { data } = await admin.from('users').select('id').eq('id', userId).maybeSingle();
  return !!data;
}

// ───────────────────────── Overview ─────────────────────────

export type Overview = {
  tenants_total: number;
  tenants_church: number;
  tenants_ministry: number;
  tenants_new_7d: number;
  tenants_new_30d: number;
  tenants_new_prev_30d: number;
  tenants_suspended: number;
  users_total: number;
  users_active_7d: number;
  users_active_30d: number;
  users_new_30d: number;
  users_new_prev_30d: number;
  volunteers_total: number;
  volunteers_new_30d: number;
  schedules_published_30d: number;
  schedules_published_prev_30d: number;
  leaders_in_pipeline: number;
  submissions_pending: number;
  events_30d: number;
  events_prev_30d: number;
  branch_reports_submitted_30d: number;
  branch_reports_approved_30d: number;
  whatsapp_tenants_enabled: number;
  whatsapp_sent_30d: number;
  whatsapp_failed_30d: number;
  signups_by_week: Array<{ week: string; count: number }>;
  attention_whatsapp: Array<{ id: string; name: string; sent: number; failed: number }>;
  attention_stalled: Array<{ id: string; name: string; created_at: string; organization_type: string }>;
};

export async function loadOverview(): Promise<Overview> {
  const admin = createAdminClient();
  const { data, error } = await admin.rpc('platform_overview');
  if (error) throw new Error(`platform_overview: ${error.message}`);
  return data as Overview;
}

// ───────────────────────── Tenants ─────────────────────────

export type TenantSummary = {
  id: string;
  name: string;
  organization_type: 'church' | 'ministry';
  country: string | null;
  city: string | null;
  created_at: string;
  status: 'active' | 'suspended';
  suspended_at: string | null;
  suspended_reason: string | null;
  owner_user_id: string | null;
  owner_email: string | null;
  users_count: number;
  volunteers_count: number;
  whatsapp_enabled: boolean;
  whatsapp_configured: boolean;
  last_activity: string | null;
  plan_code: 'free' | 'standard' | 'pro' | null;
  sub_status: 'active' | 'past_due' | 'canceled' | 'complimentary' | 'free' | null;
  sub_cycle: 'month' | 'year' | null;
  sub_provider: 'stripe' | 'pawapay' | 'none' | null;
  period_end: string | null;
};

export type TenantFilters = {
  q: string;
  type: '' | 'church' | 'ministry';
  status: '' | 'active' | 'suspended';
  whatsapp: '' | 'on' | 'off';
  sort: 'created' | 'activity';
  page: number;
};

type SP = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? '';

export function parseTenantFilters(sp: SP): TenantFilters {
  const type = one(sp.type);
  const status = one(sp.status);
  const whatsapp = one(sp.whatsapp);
  const page = Number.parseInt(one(sp.page), 10);
  return {
    q: one(sp.q).trim().slice(0, 100),
    type: type === 'church' || type === 'ministry' ? type : '',
    status: status === 'active' || status === 'suspended' ? status : '',
    whatsapp: whatsapp === 'on' || whatsapp === 'off' ? whatsapp : '',
    sort: one(sp.sort) === 'activity' ? 'activity' : 'created',
    page: Number.isFinite(page) && page > 0 ? page : 1,
  };
}

/** PostgREST's or() grammar treats , ( ) and * as syntax. Search text is
    reduced to characters that cannot change the shape of the filter. */
export function safeSearchTerm(q: string): string {
  return q.replace(/[^\p{L}\p{N}@._+\- ]/gu, '').trim();
}

export async function loadTenants(
  f: TenantFilters,
  opts: { all?: boolean } = {},
): Promise<{ rows: TenantSummary[]; total: number }> {
  const admin = createAdminClient();
  let query = admin.rpc('platform_tenant_summaries', {}, { count: 'exact' }).select('*');

  const term = safeSearchTerm(f.q);
  if (term) query = query.or(`name.ilike.*${term}*,owner_email.ilike.*${term}*`);
  if (f.type) query = query.eq('organization_type', f.type);
  if (f.status) query = query.eq('status', f.status);
  if (f.whatsapp) query = query.eq('whatsapp_enabled', f.whatsapp === 'on');

  query =
    f.sort === 'activity'
      ? query.order('last_activity', { ascending: false, nullsFirst: false })
      : query.order('created_at', { ascending: false });
  query = query.order('id');

  if (!opts.all) {
    const from = (f.page - 1) * PAGE_SIZE;
    query = query.range(from, from + PAGE_SIZE - 1);
  } else {
    query = query.limit(5000);
  }

  const { data, error, count } = await query;
  if (error) throw new Error(`platform_tenant_summaries: ${error.message}`);
  return { rows: (data ?? []) as TenantSummary[], total: count ?? 0 };
}

export async function loadTenant(id: string): Promise<TenantSummary | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const admin = createAdminClient();
  const { data, error } = await admin
    .rpc('platform_tenant_summaries')
    .select('*')
    .eq('id', id)
    .maybeSingle();
  if (error) throw new Error(`platform_tenant_summaries: ${error.message}`);
  return (data as TenantSummary | null) ?? null;
}

export type TenantMember = {
  user_id: string;
  email: string | null;
  full_name: string | null;
  tenant_role: string | null;
  last_sign_in_at: string | null;
};

export type TenantCounts = {
  volunteers: number;
  rotationGroups: number;
  schedules: number;
  events: number;
  leaders: number;
  reports: number;
  branches: number;
  zones: number;
  departments: number;
};

/** Only the columns the page shows. The token and instance id are reduced to
    a boolean in SQL (platform_tenant_summaries.whatsapp_configured) and are
    never selected here. */
export type TenantWhatsApp = {
  provider: string;
  is_enabled: boolean;
  last_test_sent_at: string | null;
  last_test_status: string | null;
  sent30: number;
  failed30: number;
};

export type TenantActivity = {
  created_at: string;
  action: string;
  entity_type: string;
  actor: string | null;
};

export async function loadTenantDetail(tenant: TenantSummary): Promise<{
  members: TenantMember[];
  counts: TenantCounts;
  whatsapp: TenantWhatsApp | null;
  activity: TenantActivity[];
}> {
  const admin = createAdminClient();
  const id = tenant.id;
  const since30 = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const head = { count: 'exact' as const, head: true };

  const [
    members,
    volunteers,
    groups,
    schedules,
    events,
    leaders,
    reports,
    branches,
    zones,
    departments,
    wa,
    sent,
    failed,
    activity,
  ] = await Promise.all([
    admin.rpc('platform_user_directory').select('user_id, email, full_name, tenant_role, last_sign_in_at').eq('church_id', id).order('email'),
    admin.from('volunteers').select('id', head).eq('church_id', id),
    admin.from('volunteer_group_memberships').select('serving_group').eq('church_id', id),
    admin.from('rotation_schedules').select('id', head).eq('church_id', id),
    admin.from('events').select('id', head).eq('church_id', id),
    admin.from('leader_development').select('id', head).eq('church_id', id),
    admin.from('branch_reports').select('id, branches!inner(church_id)', head).eq('branches.church_id', id),
    admin.from('branches').select('id', head).eq('church_id', id),
    admin.from('zones').select('id, branches!inner(church_id)', head).eq('branches.church_id', id),
    admin.from('departments').select('id', head).eq('church_id', id),
    admin
      .from('church_whatsapp_config')
      .select('provider, is_enabled, last_test_sent_at, last_test_status')
      .eq('church_id', id)
      .maybeSingle(),
    admin.from('whatsapp_send_log').select('id', head).eq('church_id', id).eq('status', 'sent').gte('created_at', since30),
    admin.from('whatsapp_send_log').select('id', head).eq('church_id', id).eq('status', 'failed').gte('created_at', since30),
    admin
      .from('audit_log')
      .select('created_at, action, entity_type, user_id')
      .eq('church_id', id)
      .order('created_at', { ascending: false })
      .limit(20),
  ]);

  const memberRows = (members.data ?? []) as TenantMember[];
  const emailById = new Map(memberRows.map((m) => [m.user_id, m.email]));
  const distinctGroups = new Set(
    ((groups.data ?? []) as Array<{ serving_group: string }>).map((g) => g.serving_group),
  );

  const waRow = wa.data as Omit<TenantWhatsApp, 'sent30' | 'failed30'> | null;

  return {
    members: memberRows,
    counts: {
      volunteers: volunteers.count ?? 0,
      rotationGroups: distinctGroups.size,
      schedules: schedules.count ?? 0,
      events: events.count ?? 0,
      leaders: leaders.count ?? 0,
      reports: reports.count ?? 0,
      branches: branches.count ?? 0,
      zones: zones.count ?? 0,
      departments: departments.count ?? 0,
    },
    whatsapp: waRow
      ? { ...waRow, sent30: sent.count ?? 0, failed30: failed.count ?? 0 }
      : null,
    activity: ((activity.data ?? []) as Array<{
      created_at: string;
      action: string;
      entity_type: string;
      user_id: string | null;
    }>).map((a) => ({
      created_at: a.created_at,
      action: a.action,
      entity_type: a.entity_type,
      actor: a.user_id ? (emailById.get(a.user_id) ?? null) : null,
    })),
  };
}

// ───────────────────────── Users ─────────────────────────

export type DirectoryUser = {
  user_id: string;
  email: string | null;
  full_name: string | null;
  created_at: string;
  last_sign_in_at: string | null;
  email_confirmed_at: string | null;
  banned_until: string | null;
  church_id: string | null;
  church_name: string | null;
  church_type: string | null;
  tenant_role: string | null;
  is_platform_admin: boolean;
};

export const USER_SEARCH_LIMIT = 100;

export async function searchUsers(q: string): Promise<DirectoryUser[]> {
  const term = safeSearchTerm(q);
  if (term.length < 2) return [];
  const admin = createAdminClient();
  const { data, error } = await admin
    .rpc('platform_user_directory')
    .select('*')
    .or(`email.ilike.*${term}*,full_name.ilike.*${term}*`)
    .order('email')
    .limit(USER_SEARCH_LIMIT);
  if (error) throw new Error(`platform_user_directory: ${error.message}`);
  return (data ?? []) as DirectoryUser[];
}

export async function directoryUser(userId: string): Promise<DirectoryUser | null> {
  if (!/^[0-9a-f-]{36}$/i.test(userId)) return null;
  const admin = createAdminClient();
  const { data } = await admin
    .rpc('platform_user_directory')
    .select('*')
    .eq('user_id', userId)
    .maybeSingle();
  return (data as DirectoryUser | null) ?? null;
}

export function isBanned(u: Pick<DirectoryUser, 'banned_until'>): boolean {
  return !!u.banned_until && new Date(u.banned_until).getTime() > Date.now();
}

// ───────────────────────── WhatsApp ─────────────────────────

export type WhatsAppHealth = {
  sent: number;
  failed: number;
  top_errors: Array<{ message: string; count: number }>;
  per_tenant: Array<{
    id: string;
    name: string;
    organization_type: string;
    enabled: boolean;
    provider: string | null;
    sent: number;
    failed: number;
  }>;
};

export async function loadWhatsAppHealth(days: 7 | 30): Promise<WhatsAppHealth> {
  const admin = createAdminClient();
  const { data, error } = await admin.rpc('platform_whatsapp_health', { p_days: days });
  if (error) throw new Error(`platform_whatsapp_health: ${error.message}`);
  return data as WhatsAppHealth;
}

// ───────────────────────── Audit ─────────────────────────

export type AuditRow = {
  id: string;
  created_at: string;
  actor_email: string;
  action: string;
  target_type: string | null;
  target_id: string | null;
  target_label: string | null;
  details: Record<string, unknown> | null;
};

export async function loadAudit(f: {
  action: string;
  actor: string;
  page: number;
}): Promise<{ rows: AuditRow[]; total: number }> {
  const admin = createAdminClient();
  let query = admin
    .from('platform_audit_log')
    .select('id, created_at, actor_email, action, target_type, target_id, target_label, details', {
      count: 'exact',
    })
    .order('created_at', { ascending: false });
  if (f.action) query = query.eq('action', f.action);
  const actor = safeSearchTerm(f.actor);
  if (actor) query = query.ilike('actor_email', `%${actor}%`);
  const from = (f.page - 1) * PAGE_SIZE;
  const { data, error, count } = await query.range(from, from + PAGE_SIZE - 1);
  if (error) throw new Error(`platform_audit_log: ${error.message}`);
  return { rows: (data ?? []) as AuditRow[], total: count ?? 0 };
}

// ───────────────────────── Team ─────────────────────────

export type TeamMember = {
  user_id: string;
  email: string | null;
  role: 'owner' | 'support';
  created_at: string;
};

export async function loadTeam(): Promise<TeamMember[]> {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from('platform_admins')
    .select('user_id, role, created_at')
    .order('created_at');
  if (error) throw new Error(`platform_admins: ${error.message}`);
  const rows = (data ?? []) as Array<Omit<TeamMember, 'email'>>;
  const emails = await Promise.all(
    rows.map(async (r) => {
      const { data: u } = await admin.auth.admin.getUserById(r.user_id);
      return u.user?.email ?? null;
    }),
  );
  return rows.map((r, i) => ({ ...r, email: emails[i] }));
}
