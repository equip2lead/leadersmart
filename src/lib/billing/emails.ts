import 'server-only';

import { Resend } from 'resend';
import { formatMoney } from './plans';

// Renewal reminders for Mobile Money subscriptions (which do not renew on
// their own). LeaderSmart design: indigo #312E81 header, gold #F5B700 bar.

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

type ReminderInput = {
  lang: 'en' | 'fr';
  churchName: string;
  planName: string;
  daysLeft: 7 | 1;
  periodEnd: Date;
  amountXaf: number;
  renewUrl: string;
};

const COPY = {
  en: {
    subject: (d: number, plan: string) =>
      d === 1 ? `Your LeaderSmart ${plan} plan ends tomorrow` : `Your LeaderSmart ${plan} plan ends in 7 days`,
    hello: 'Hello,',
    body: (church: string, plan: string, date: string) =>
      `The ${plan} plan for ${church} is paid until ${date}. Mobile Money payments do not renew automatically, so please renew to keep every feature without interruption.`,
    after: 'If you do not renew, your data stays safe: after a 7-day grace period the church moves to the Free plan until you renew.',
    amount: 'Renewal amount',
    cta: 'Renew now',
    footer: 'You receive this because you manage billing for this church on LeaderSmart.',
  },
  fr: {
    subject: (d: number, plan: string) =>
      d === 1 ? `Votre forfait LeaderSmart ${plan} se termine demain` : `Votre forfait LeaderSmart ${plan} se termine dans 7 jours`,
    hello: 'Bonjour,',
    body: (church: string, plan: string, date: string) =>
      `Le forfait ${plan} de ${church} est payé jusqu’au ${date}. Les paiements Mobile Money ne se renouvellent pas automatiquement : pensez à renouveler pour garder toutes les fonctionnalités sans interruption.`,
    after: 'Sans renouvellement, vos données restent en sécurité : après un délai de grâce de 7 jours, l’église passe au forfait Gratuit jusqu’au renouvellement.',
    amount: 'Montant du renouvellement',
    cta: 'Renouveler maintenant',
    footer: 'Vous recevez ce message car vous gérez la facturation de cette église sur LeaderSmart.',
  },
} as const;

export function reminderEmail(i: ReminderInput): { subject: string; html: string; text: string } {
  const c = COPY[i.lang];
  const date = i.periodEnd.toLocaleDateString(i.lang === 'fr' ? 'fr-FR' : 'en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
  const amount = formatMoney(i.amountXaf, 'XAF', i.lang);
  const body = c.body(i.churchName, i.planName, date);
  const subject = c.subject(i.daysLeft, i.planName);
  const html = `<!doctype html><html><body style="margin:0;background:#f3f4f6;font-family:Arial,Helvetica,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:12px;overflow:hidden">
<tr><td style="background:#312E81;padding:20px 24px;color:#ffffff;font-size:18px;font-weight:bold">LeaderSmart</td></tr>
<tr><td style="background:#F5B700;height:6px;line-height:6px;font-size:0">&nbsp;</td></tr>
<tr><td style="padding:24px;color:#111827;font-size:15px;line-height:1.55">
<p style="margin:0 0 12px">${esc(c.hello)}</p>
<p style="margin:0 0 12px">${esc(body)}</p>
<p style="margin:0 0 20px;color:#374151">${esc(c.amount)}: <strong>${esc(amount)}</strong></p>
<p style="margin:0 0 24px"><a href="${esc(i.renewUrl)}" style="display:inline-block;background:#F5B700;color:#1A1E3F;font-weight:bold;text-decoration:none;padding:12px 22px;border-radius:999px">${esc(c.cta)}</a></p>
<p style="margin:0 0 8px;color:#6b7280;font-size:13px">${esc(c.after)}</p>
<p style="margin:16px 0 0;color:#9ca3af;font-size:12px">${esc(c.footer)}</p>
</td></tr></table></td></tr></table></body></html>`;
  const text = [c.hello, '', body, '', `${c.amount}: ${amount}`, '', `${c.cta}: ${i.renewUrl}`, '', c.after, '', c.footer].join('\n');
  return { subject, html, text };
}

export async function sendReminder(to: string[], mail: { subject: string; html: string; text: string }): Promise<boolean> {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.CONTACT_FROM_EMAIL;
  if (!key || !from || to.length === 0) {
    console.warn('[billing] reminder not sent: RESEND_API_KEY / CONTACT_FROM_EMAIL missing or no recipients');
    return false;
  }
  try {
    const { error } = await new Resend(key).emails.send({
      from,
      to,
      replyTo: process.env.CONTACT_TO_EMAIL || undefined,
      ...mail,
    });
    if (error) {
      console.error('[billing] Resend rejected reminder', error.message);
      return false;
    }
    return true;
  } catch (e) {
    console.error('[billing] reminder send failed', e);
    return false;
  }
}
