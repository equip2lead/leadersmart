import 'server-only';

import { assertPlatformAdmin, type PlatformAdmin, type PlatformRole } from './guard';
import { takePlatformToken } from './rate-limit';

// The envelope every platform server action runs inside, in this order:
//   1. assertPlatformAdmin(minRole) — throws for anyone not allowed, so a
//      direct POST to the action id from a non-admin is rejected before any
//      input is looked at.
//   2. per-user rate limit
//   3. reason: required, trimmed, bounded
//   4. the action body, which performs the change AND writes its audit row
//      (logPlatformAction throws if the row cannot be written)
// Errors come back as i18n keys under `error.*`; nothing from the database is
// echoed to the browser.

export type PlatformActionResult =
  | { ok: true; values?: Record<string, string | number> }
  | { ok: false; error: string };

export class PlatformActionError extends Error {
  constructor(public readonly key: string) {
    super(key);
  }
}

const REASON_MIN = 3;
const REASON_MAX = 500;

export async function runPlatformAction(
  minRole: PlatformRole,
  rawReason: unknown,
  body: (me: PlatformAdmin, reason: string) => Promise<PlatformActionResult>,
  opts: { reasonOptional?: boolean } = {},
): Promise<PlatformActionResult> {
  const me = await assertPlatformAdmin(minRole);

  if (!takePlatformToken(me.userId)) return { ok: false, error: 'error.rate_limited' };

  const reason = typeof rawReason === 'string' ? rawReason.trim() : '';
  if (!opts.reasonOptional && reason.length < REASON_MIN) {
    return { ok: false, error: 'common.reason_required' };
  }

  try {
    return await body(me, reason.slice(0, REASON_MAX));
  } catch (e) {
    if (e instanceof PlatformActionError) return { ok: false, error: e.key };
    if (e instanceof Error && e.message === 'audit_failed') {
      return { ok: false, error: 'error.audit_failed' };
    }
    console.error('[platform] action failed', e);
    return { ok: false, error: 'error.generic' };
  }
}

export function isUuid(v: unknown): v is string {
  return typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
}
