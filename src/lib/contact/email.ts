import 'server-only';

import { Resend } from 'resend';
import type { ContactData } from './schema';

// Outbound notification to the operator. Sent from the verified Resend
// domain (mail.leadersmart.app) with reply_to set to the visitor, so pressing
// Reply in Gmail answers them directly.

const TOPIC_LABEL: Record<ContactData['topic'], string> = {
  support: 'Support',
  question: 'Question about LeaderSmart',
  partnership: 'Partnership',
  other: 'Other',
};

export type ContactMeta = { language: 'en' | 'fr'; pageUrl: string | null; at: Date };

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

/** Header-safe: no CR/LF, bounded. */
const oneLine = (s: string, max = 80) => s.replace(/[\r\n]+/g, ' ').slice(0, max);

export function contactSubject(d: ContactData): string {
  return `[LeaderSmart Contact] ${TOPIC_LABEL[d.topic]} — ${oneLine(d.name)}`;
}

function rows(d: ContactData, m: ContactMeta): Array<[string, string]> {
  return [
    ['Name', d.name],
    ['Email', d.email],
    ['Church / ministry', d.church || '—'],
    ['Phone / WhatsApp', d.phone || '—'],
    ['Topic', TOPIC_LABEL[d.topic]],
    ['Page', m.pageUrl || '—'],
    ['Language', m.language.toUpperCase()],
    ['Time (UTC)', m.at.toISOString().replace('T', ' ').slice(0, 16)],
  ];
}

export function contactText(d: ContactData, m: ContactMeta): string {
  return [
    'New message from the LeaderSmart contact form',
    '',
    ...rows(d, m).map(([k, v]) => `${k}: ${v}`),
    '',
    'Message:',
    d.message,
    '',
    '— Reply to this email to answer the sender directly.',
  ].join('\n');
}

export function contactHtml(d: ContactData, m: ContactMeta): string {
  const tr = rows(d, m)
    .map(
      ([k, v]) =>
        `<tr><td style="padding:6px 12px 6px 0;color:#6b7280;font-size:13px;white-space:nowrap;vertical-align:top">${esc(k)}</td>` +
        `<td style="padding:6px 0;color:#111827;font-size:14px">${esc(v)}</td></tr>`,
    )
    .join('');
  return `<!doctype html><html><body style="margin:0;background:#f3f4f6;font-family:Arial,Helvetica,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:12px;overflow:hidden">
<tr><td style="background:#312E81;padding:20px 24px;color:#ffffff;font-size:18px;font-weight:bold">LeaderSmart · Contact form</td></tr>
<tr><td style="background:#F5B700;height:6px;line-height:6px;font-size:0">&nbsp;</td></tr>
<tr><td style="padding:24px">
<table role="presentation" cellpadding="0" cellspacing="0">${tr}</table>
<p style="margin:20px 0 6px;color:#6b7280;font-size:13px">Message</p>
<div style="white-space:pre-wrap;color:#111827;font-size:15px;line-height:1.5;border-left:3px solid #F5B700;padding-left:12px">${esc(d.message)}</div>
<p style="margin:24px 0 0;color:#6b7280;font-size:12px">Reply to this email to answer ${esc(d.name)} directly.</p>
</td></tr></table></td></tr></table></body></html>`;
}

/** Returns true if Resend accepted the message; false when not configured or
    on failure (the message is stored either way). */
export async function sendContactEmail(d: ContactData, m: ContactMeta): Promise<boolean> {
  const key = process.env.RESEND_API_KEY;
  const to = process.env.CONTACT_TO_EMAIL;
  const from = process.env.CONTACT_FROM_EMAIL;
  if (!key || !to || !from) {
    console.warn(
      '[contact] RESEND_API_KEY / CONTACT_TO_EMAIL / CONTACT_FROM_EMAIL not set — message stored but not emailed.',
    );
    return false;
  }
  try {
    const resend = new Resend(key);
    const { error } = await resend.emails.send({
      from,
      to: [to],
      replyTo: d.email,
      subject: contactSubject(d),
      html: contactHtml(d, m),
      text: contactText(d, m),
    });
    if (error) {
      console.error('[contact] Resend rejected the message:', error.name, error.message);
      return false;
    }
    return true;
  } catch (e) {
    console.error('[contact] Resend call failed:', e);
    return false;
  }
}
