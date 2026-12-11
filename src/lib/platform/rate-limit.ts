import 'server-only';

// Per-user rate limit for platform server actions.
//
// A sliding window held in process memory. On Vercel that is per serverless
// instance, so the effective ceiling is "N per instance per window" — fine for
// its purpose, which is to stop a runaway click loop or a scripted burst from
// one stolen session, not to be a distributed quota. Every mutating action is
// also audit-logged, which is the durable record.

const WINDOW_MS = 60_000;
const MAX_PER_WINDOW = 20;

const hits = new Map<string, number[]>();

/** Records one hit; returns false when the caller is over the limit. */
export function takePlatformToken(userId: string): boolean {
  const now = Date.now();
  const recent = (hits.get(userId) ?? []).filter((t) => now - t < WINDOW_MS);
  if (recent.length >= MAX_PER_WINDOW) {
    hits.set(userId, recent);
    return false;
  }
  recent.push(now);
  hits.set(userId, recent);
  return true;
}
