import { COUNTRIES } from '@/lib/countries';
import type { AppLanguage } from '@/lib/types';
import { pt } from './i18n';

const BY_CODE = new Map(COUNTRIES.map((c) => [c.code, c]));

/** churches.country holds an ISO code from onboarding, or free text from
    older rows; show a name either way. */
export function countryName(v: string | null, lang: AppLanguage): string {
  if (!v) return pt('common.none', lang);
  const c = BY_CODE.get(v.toUpperCase());
  return c ? `${c.flag} ${c.name}` : v;
}

/** RFC 4180 field, plus a leading apostrophe on anything a spreadsheet would
    evaluate as a formula (CSV injection). Tenant names are user input. */
export function csvField(v: unknown): string {
  let s = v === null || v === undefined ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
