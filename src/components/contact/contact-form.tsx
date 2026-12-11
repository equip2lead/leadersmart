'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import { AlertTriangle, CheckCircle2, Send } from 'lucide-react';
import { t } from '@/lib/i18n';
import type { AppLanguage } from '@/lib/types';
import {
  CONTACT_TOPICS,
  contactSchema,
  fieldErrorsOf,
  type ContactInput,
} from '@/lib/contact/schema';
import { submitContact } from '@/app/contact/actions';

// The contact form, shared by /contact and the landing ContactDialog.
// Landing palette (navy #1A1E3F, yellow #EFCB4A), mobile-first.

type Fields = Required<ContactInput>;
const EMPTY: Fields = { name: '', email: '', church: '', phone: '', topic: '' as Fields['topic'], message: '' };

const inputCls =
  'block w-full rounded-xl border border-[#1A1E3F]/15 bg-white px-4 py-3 text-base text-[#1A1E3F] placeholder:text-[#3D4470]/50 focus:border-[#1A1E3F] focus:outline-none focus:ring-2 focus:ring-[#EFCB4A]/60 sm:text-sm';

export function ContactForm({ lang, onDone }: { lang: AppLanguage; onDone?: () => void }) {
  const [f, setF] = useState<Fields>(EMPTY);
  const [errors, setErrors] = useState<Partial<Record<keyof Fields, string>>>({});
  const [status, setStatus] = useState<'idle' | 'sent' | 'error'>('idle');
  const [errorKey, setErrorKey] = useState('contact.err.server');
  const [pending, start] = useTransition();
  const [website, setWebsite] = useState('');
  const renderedAt = useRef<number>(0);

  useEffect(() => {
    renderedAt.current = Date.now();
  }, []);

  const set = (k: keyof Fields) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    setF((p) => ({ ...p, [k]: e.target.value }));
    if (errors[k]) setErrors((p) => ({ ...p, [k]: undefined }));
  };

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const parsed = contactSchema.safeParse(f);
    if (!parsed.success) {
      setErrors(fieldErrorsOf(parsed.error));
      return;
    }
    setErrors({});
    start(async () => {
      try {
        const res = await submitContact({
          ...f,
          website,
          renderedAt: renderedAt.current,
          language: lang,
          pageUrl: window.location.href,
        });
        if (res.ok) {
          setStatus('sent');
          setF(EMPTY);
          return;
        }
        if (res.error === 'invalid') {
          setErrors(res.fieldErrors);
          setStatus('idle');
          return;
        }
        setErrorKey(`contact.err.${res.error}`);
        setStatus('error');
      } catch {
        setErrorKey('contact.err.server');
        setStatus('error');
      }
    });
  }

  if (status === 'sent') {
    return (
      <div role="status" className="py-6 text-center">
        <CheckCircle2 className="mx-auto h-12 w-12 text-[#5E8C4E]" aria-hidden="true" />
        <p className="mt-4 text-lg font-bold text-[#1A1E3F]">{t('contact.success.title', lang)}</p>
        <p className="mt-2 text-sm text-[#3D4470]">{t('contact.success.body', lang)}</p>
        <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:justify-center">
          <button
            type="button"
            onClick={() => {
              renderedAt.current = Date.now();
              setStatus('idle');
            }}
            className="rounded-full border border-[#1A1E3F]/15 px-5 py-2.5 text-sm font-semibold text-[#1A1E3F] hover:bg-[#F9F4E7]"
          >
            {t('contact.success.again', lang)}
          </button>
          {onDone && (
            <button
              type="button"
              onClick={onDone}
              className="rounded-full bg-[#1A1E3F] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#2A2F5C]"
            >
              {t('contact.close', lang)}
            </button>
          )}
        </div>
      </div>
    );
  }

  const label = (k: keyof Fields, required: boolean) => (
    <span className="mb-1.5 block text-sm font-semibold text-[#1A1E3F]">
      {t(`contact.${k}`, lang)}
      {required ? (
        <span className="text-red-600"> *</span>
      ) : (
        <span className="font-normal text-[#3D4470]/70"> ({t('contact.optional', lang)})</span>
      )}
    </span>
  );
  const err = (k: keyof Fields) =>
    errors[k] ? (
      <span id={`contact-${k}-err`} className="mt-1 block text-xs font-medium text-red-600">
        {t(errors[k]!, lang)}
      </span>
    ) : null;
  const aria = (k: keyof Fields) => ({
    'aria-invalid': !!errors[k] || undefined,
    'aria-describedby': errors[k] ? `contact-${k}-err` : undefined,
  });

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      {/* Honeypot: off-screen, unreachable by keyboard, ignored by autofill. */}
      <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
        <label>
          Website
          <input type="text" name="website" tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
        </label>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block">
          {label('name', true)}
          <input value={f.name} onChange={set('name')} autoComplete="name" maxLength={120} className={inputCls} {...aria('name')} />
          {err('name')}
        </label>
        <label className="block">
          {label('email', true)}
          <input type="email" inputMode="email" value={f.email} onChange={set('email')} autoComplete="email" maxLength={254} className={inputCls} {...aria('email')} />
          {err('email')}
        </label>
        <label className="block">
          {label('church', false)}
          <input value={f.church} onChange={set('church')} autoComplete="organization" maxLength={160} className={inputCls} {...aria('church')} />
          {err('church')}
        </label>
        <label className="block">
          {label('phone', false)}
          <input type="tel" inputMode="tel" value={f.phone} onChange={set('phone')} autoComplete="tel" maxLength={40} className={inputCls} {...aria('phone')} />
          {err('phone')}
        </label>
      </div>

      <label className="block">
        {label('topic', true)}
        <select value={f.topic} onChange={set('topic')} className={inputCls} {...aria('topic')}>
          <option value="" disabled>
            {t('contact.topic.placeholder', lang)}
          </option>
          {CONTACT_TOPICS.map((k) => (
            <option key={k} value={k}>
              {t(`contact.topic.${k}`, lang)}
            </option>
          ))}
        </select>
        {err('topic')}
      </label>

      <label className="block">
        {label('message', true)}
        <textarea
          value={f.message}
          onChange={set('message')}
          rows={5}
          maxLength={5000}
          placeholder={t('contact.message.placeholder', lang)}
          className={inputCls}
          {...aria('message')}
        />
        {err('message')}
      </label>

      {status === 'error' && (
        <div role="alert" className="flex items-start gap-2 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            {t(errorKey, lang)} <span className="font-semibold">{t('contact.retry', lang)} ↓</span>
          </span>
        </div>
      )}

      <p className="text-xs text-[#3D4470]/70">{t('contact.required_note', lang)}</p>

      <button
        type="submit"
        disabled={pending}
        className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#EFCB4A] px-6 py-3 text-sm font-bold text-[#1A1E3F] transition hover:bg-[#D9B531] disabled:opacity-60 sm:w-auto"
      >
        <Send className="h-4 w-4" aria-hidden="true" />
        {pending ? t('contact.sending', lang) : status === 'error' ? t('contact.retry', lang) : t('contact.submit', lang)}
      </button>
    </form>
  );
}
