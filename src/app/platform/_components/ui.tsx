import Link from 'next/link';
import { cn } from '@/lib/cn';
import { pfill, pt } from '@/lib/platform/i18n';
import type { AppLanguage } from '@/lib/types';

// Small presentational pieces shared by /platform pages. Server components;
// nothing here fetches.

export function PHeading({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-ink">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-body">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function Kpi({
  label,
  value,
  lines = [],
  href,
}: {
  label: string;
  value: string | number;
  lines?: string[];
  href?: string;
}) {
  const body = (
    <>
      <p className="text-xs font-semibold uppercase tracking-wide text-muted">{label}</p>
      <p className="mt-2 text-3xl font-bold text-ink">{value}</p>
      {lines.map((l) => (
        <p key={l} className="mt-1 text-xs text-body">
          {l}
        </p>
      ))}
    </>
  );
  const cls = 'rounded-xl border border-gray-100 bg-white p-5 shadow-card';
  return href ? (
    <Link href={href} className={cn(cls, 'block transition hover:shadow-card-hover')}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}

export function Section({ title, children, className }: { title: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={cn('rounded-xl border border-gray-100 bg-white p-5 shadow-card', className)}>
      <h2 className="mb-3 text-sm font-semibold text-ink">{title}</h2>
      {children}
    </section>
  );
}

export function TypeBadge({ type, lang }: { type: string | null; lang: AppLanguage }) {
  if (!type) return <span className="text-muted">{pt('common.none', lang)}</span>;
  const ministry = type === 'ministry';
  return (
    <span
      className={cn(
        'inline-flex rounded-full px-2 py-0.5 text-xs font-semibold',
        ministry ? 'bg-violet-50 text-violet-700' : 'bg-indigo-royal-50 text-indigo-royal-700',
      )}
    >
      {pt(ministry ? 'common.ministry' : 'common.church', lang)}
    </span>
  );
}

export function StatusBadge({ status, lang }: { status: string; lang: AppLanguage }) {
  const suspended = status === 'suspended';
  return (
    <span
      className={cn(
        'inline-flex rounded-full px-2 py-0.5 text-xs font-semibold',
        suspended ? 'bg-red-50 text-red-700' : 'bg-emerald-50 text-emerald-700',
      )}
    >
      {pt(suspended ? 'common.suspended' : 'common.active', lang)}
    </span>
  );
}

export function OnOff({ on, lang }: { on: boolean; lang: AppLanguage }) {
  return (
    <span className={on ? 'font-semibold text-emerald-700' : 'text-muted'}>
      {pt(on ? 'common.on' : 'common.off', lang)}
    </span>
  );
}

export function Table({ head, children, empty, lang }: { head: string[]; children: React.ReactNode; empty: boolean; lang: AppLanguage }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-gray-100 bg-white shadow-card">
      <table className="min-w-full divide-y divide-gray-100 text-sm">
        <thead className="bg-gray-50">
          <tr>
            {head.map((h) => (
              <th key={h} className="whitespace-nowrap px-4 py-2.5 text-left text-xs font-semibold uppercase tracking-wide text-muted">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-50">
          {empty ? (
            <tr>
              <td colSpan={head.length} className="px-4 py-8 text-center text-muted">
                {pt('common.empty', lang)}
              </td>
            </tr>
          ) : (
            children
          )}
        </tbody>
      </table>
    </div>
  );
}

export const td = 'whitespace-nowrap px-4 py-2.5 text-body';

/** Pagination links that keep every other query param. */
export function Pager({
  basePath,
  params,
  page,
  total,
  pageSize,
  lang,
}: {
  basePath: string;
  params: Record<string, string>;
  page: number;
  total: number;
  pageSize: number;
  lang: AppLanguage;
}) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const href = (p: number) => {
    const qs = new URLSearchParams({ ...params, page: String(p) });
    return `${basePath}?${qs.toString()}`;
  };
  const btn = 'rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-sm font-medium text-ink hover:bg-gray-50';
  return (
    <div className="mt-4 flex items-center justify-between gap-3 text-sm text-body">
      <span>{pfill('common.page', lang, { page, pages, total })}</span>
      <div className="flex gap-2">
        {page > 1 && (
          <Link className={btn} href={href(page - 1)}>
            {pt('common.prev', lang)}
          </Link>
        )}
        {page < pages && (
          <Link className={btn} href={href(page + 1)}>
            {pt('common.next', lang)}
          </Link>
        )}
      </div>
    </div>
  );
}

/** Plain GET filter bar: a <form> so it works without client JS. */
export function FilterBar({ children, lang }: { children: React.ReactNode; lang: AppLanguage }) {
  return (
    <form method="GET" className="mb-4 flex flex-wrap items-end gap-3 rounded-xl border border-gray-100 bg-white p-4 shadow-card">
      {children}
      <button type="submit" className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800">
        {pt('common.apply', lang)}
      </button>
    </form>
  );
}

export function FieldLabel({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1 text-xs font-medium text-muted">
      {label}
      {children}
    </label>
  );
}

export const fieldCls =
  'rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-ink focus:border-indigo-royal-500 focus:outline-none focus:ring-2 focus:ring-indigo-royal-500/20';
