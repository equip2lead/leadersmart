'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { AlertTriangle, X } from 'lucide-react';
import { cn } from '@/lib/cn';
import { pfill, pt } from '@/lib/platform/i18n';
import type { AppLanguage } from '@/lib/types';

// Button → confirm modal with a required reason → server action → toast.
// Every mutating control in /platform goes through this, so "confirm modal,
// reason required, toast on result" holds by construction. The server action
// enforces the reason too; the client check is only for a nicer message.

export type ActionResult =
  | { ok: true; values?: Record<string, string | number> }
  | { ok: false; error: string };

export function ConfirmAction({
  lang,
  label,
  title,
  body,
  doneKey,
  values,
  destructive = false,
  run,
  variant = 'button',
  reasonOptional = false,
}: {
  lang: AppLanguage;
  label: string;
  title: string;
  body: string;
  /** i18n key for the success toast; filled with `values` + the result's. */
  doneKey: string;
  values: Record<string, string | number>;
  destructive?: boolean;
  run: (reason: string) => Promise<ActionResult>;
  variant?: 'button' | 'link';
  /** Low-risk actions (e.g. marking a message handled) may skip the reason. */
  reasonOptional?: boolean;
}) {
  const router = useRouter();
  const ref = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  // Toasts are drawn by <ToastHost/> in the layout, so they survive this
  // button unmounting after a refresh (e.g. a removed team row).
  function setToast(t: { ok: boolean; text: string }) {
    window.dispatchEvent(new CustomEvent('platform-toast', { detail: t }));
  }

  function close() {
    if (pending) return;
    setOpen(false);
    setReason('');
    setError(null);
  }

  function confirm() {
    if (!reasonOptional && reason.trim().length < 3) {
      setError(pt('common.reason_required', lang));
      return;
    }
    setError(null);
    start(async () => {
      let res: ActionResult;
      try {
        res = await run(reason.trim());
      } catch {
        res = { ok: false, error: 'error.not_found' };
      }
      if (!res.ok) {
        setError(pt(res.error, lang));
        setToast({ ok: false, text: pt(res.error, lang) });
        return;
      }
      setOpen(false);
      setReason('');
      setToast({ ok: true, text: pfill(doneKey, lang, { ...values, ...(res.values ?? {}) }) });
      router.refresh();
    });
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={
          variant === 'link'
            ? cn('text-xs font-semibold hover:underline', destructive ? 'text-red-700' : 'text-indigo-royal-700')
            : cn(
                'inline-flex w-full items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold transition',
                destructive
                  ? 'border border-red-200 text-red-700 hover:bg-red-50'
                  : 'border border-gray-200 text-ink hover:bg-gray-50',
              )
        }
      >
        {label}
      </button>

      <dialog
        ref={ref}
        onCancel={(e) => {
          e.preventDefault();
          close();
        }}
        className="w-full max-w-md rounded-2xl border-0 bg-transparent p-0 backdrop:bg-black/50"
      >
        <div className="rounded-2xl bg-white p-6 shadow-xl">
          <div className="flex items-start gap-3">
            <div
              className={cn(
                'flex h-10 w-10 shrink-0 items-center justify-center rounded-lg',
                destructive ? 'bg-red-50 text-red-600' : 'bg-slate-100 text-slate-700',
              )}
            >
              <AlertTriangle className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0 flex-1">
              <h2 className="text-base font-semibold text-ink">{title}</h2>
              <p className="mt-2 text-sm text-body">{body}</p>
            </div>
            <button
              type="button"
              onClick={close}
              className="rounded-md p-1 text-muted hover:bg-gray-50 hover:text-ink"
              aria-label={pt('common.cancel', lang)}
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <label className="mt-4 block text-sm font-medium text-ink">
            {reasonOptional ? pt('common.note', lang) : pt('common.reason', lang)}
            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              maxLength={500}
              rows={3}
              required
              placeholder={pt('common.reason_placeholder', lang)}
              className="mt-1.5 block w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:border-indigo-royal-500 focus:outline-none focus:ring-2 focus:ring-indigo-royal-500/20"
            />
          </label>

          {error && (
            <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
              {error}
            </p>
          )}

          <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button type="button" onClick={close} disabled={pending} className="btn-secondary">
              {pt('common.cancel', lang)}
            </button>
            <button
              type="button"
              onClick={confirm}
              disabled={pending}
              className={
                destructive
                  ? 'inline-flex items-center justify-center rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-60'
                  : 'inline-flex items-center justify-center rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60'
              }
            >
              {pending ? pt('common.working', lang) : pt('common.confirm', lang)}
            </button>
          </div>
        </div>
      </dialog>

    </>
  );
}
