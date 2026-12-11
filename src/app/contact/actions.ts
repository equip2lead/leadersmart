'use server';

import { createHash } from 'node:crypto';
import { headers } from 'next/headers';
import { createAdminClient, hasAdminKey } from '@/lib/supabase/admin';
import {
  MIN_FILL_MS,
  contactSchema,
  fieldErrorsOf,
  type ContactResult,
  type ContactSubmission,
} from '@/lib/contact/schema';
import { sendContactEmail } from '@/lib/contact/email';

// Public, unauthenticated. Order of checks: honeypot → fill time → schema →
// per-IP rate limit (5/hour, counted from stored rows so it holds across
// serverless instances) → store → email. Storing comes first so a Resend
// outage or missing key never loses a message.

const RATE_LIMIT = 5;
const RATE_WINDOW_MS = 60 * 60 * 1000;

async function clientIpHash(): Promise<string> {
  const h = await headers();
  const ip =
    h.get('x-real-ip') ||
    h.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    'unknown';
  // Salted so the stored value cannot be reversed to an address by lookup.
  const salt = process.env.CONTACT_IP_SALT || process.env.SUPABASE_SERVICE_ROLE_KEY || 'leadersmart-contact';
  return createHash('sha256').update(`${salt}:${ip}`).digest('hex').slice(0, 32);
}

function safePageUrl(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  try {
    const u = new URL(v);
    return u.protocol === 'https:' || u.protocol === 'http:' ? `${u.origin}${u.pathname}`.slice(0, 500) : null;
  } catch {
    return null;
  }
}

export async function submitContact(input: ContactSubmission): Promise<ContactResult> {
  if (!input || typeof input !== 'object') return { ok: false, error: 'server' };

  // Honeypot: a bot filled the hidden field. Pretend it worked, store nothing.
  if (typeof input.website === 'string' && input.website.trim() !== '') {
    console.warn('[contact] honeypot triggered; submission dropped');
    return { ok: true };
  }

  // Too fast to be a person typing (or renderedAt missing/forged in the future).
  const renderedAt = Number(input.renderedAt);
  const elapsed = Date.now() - renderedAt;
  if (!Number.isFinite(renderedAt) || elapsed < MIN_FILL_MS) {
    console.warn('[contact] submitted too quickly; rejected', { elapsed });
    return { ok: false, error: 'too_fast' };
  }

  const parsed = contactSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: 'invalid', fieldErrors: fieldErrorsOf(parsed.error) };
  }
  const data = parsed.data;
  const language: 'en' | 'fr' = input.language === 'fr' ? 'fr' : 'en';
  const pageUrl = safePageUrl(input.pageUrl);
  const ipHash = await clientIpHash();

  const admin = hasAdminKey() ? createAdminClient() : null;
  if (!admin) console.warn('[contact] SUPABASE_SERVICE_ROLE_KEY not set — cannot store or rate-limit.');

  if (admin) {
    const since = new Date(Date.now() - RATE_WINDOW_MS).toISOString();
    const { count } = await admin
      .from('contact_messages')
      .select('id', { count: 'exact', head: true })
      .eq('ip_hash', ipHash)
      .gte('created_at', since);
    if ((count ?? 0) >= RATE_LIMIT) return { ok: false, error: 'rate_limited' };
  }

  let storedId: string | null = null;
  if (admin) {
    const { data: row, error } = await admin
      .from('contact_messages')
      .insert({
        name: data.name,
        email: data.email,
        church: data.church || null,
        phone: data.phone || null,
        topic: data.topic,
        message: data.message,
        language,
        page_url: pageUrl,
        ip_hash: ipHash,
      })
      .select('id')
      .single();
    if (error) console.error('[contact] insert failed:', error.message);
    storedId = (row?.id as string | undefined) ?? null;
  }

  const sent = await sendContactEmail(data, { language, pageUrl, at: new Date() });
  if (storedId && sent) {
    await admin!.from('contact_messages').update({ email_sent: true }).eq('id', storedId);
  }

  // Success if the message landed somewhere Denis will see it.
  if (!storedId && !sent) return { ok: false, error: 'server' };
  return { ok: true };
}
