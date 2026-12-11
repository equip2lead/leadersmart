'use client';

import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { t } from '@/lib/i18n';
import type { AppLanguage } from '@/lib/types';
import { ContactForm } from './contact-form';

// A trigger plus the modal it opens. Drop it anywhere a "Contact" link
// belongs; server components can render it too (it is its own client
// boundary). Without JS the trigger is a plain link to /contact.
export function ContactButton({
  lang,
  label,
  className,
  onOpen,
}: {
  lang: AppLanguage;
  label: string;
  className?: string;
  onOpen?: () => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <a
        href="/contact"
        onClick={(e) => {
          e.preventDefault();
          onOpen?.();
          setOpen(true);
        }}
        className={className}
      >
        {label}
      </a>
      <ContactDialog lang={lang} open={open} onClose={() => setOpen(false)} />
    </>
  );
}

export function ContactDialog({
  lang,
  open,
  onClose,
}: {
  lang: AppLanguage;
  open: boolean;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  // Remount the form each time the dialog opens, so the 3-second timer and
  // any previous success state start fresh.
  const [session, setSession] = useState(0);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      setSession((n) => n + 1);
      d.showModal();
    }
    if (!open && d.open) d.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
      aria-labelledby="contact-dialog-title"
      className="m-0 mt-auto max-h-[92dvh] w-full max-w-none overflow-y-auto rounded-t-3xl border-0 bg-[#FDFCF7] p-0 backdrop:bg-[#1A1E3F]/50 sm:m-auto sm:max-w-xl sm:rounded-3xl"
    >
      <div className="relative p-5 sm:p-8">
        <button
          type="button"
          onClick={onClose}
          aria-label={t('contact.close', lang)}
          className="absolute right-3 top-3 rounded-full p-2 text-[#3D4470] hover:bg-[#F9F4E7]"
        >
          <X className="h-5 w-5" />
        </button>
        <h2 id="contact-dialog-title" className="pr-10 text-xl font-bold text-[#1A1E3F]">
          {t('contact.title', lang)}
        </h2>
        <p className="mb-5 mt-1 text-sm text-[#3D4470]">{t('contact.subtitle', lang)}</p>
        {open && <ContactForm key={session} lang={lang} onDone={onClose} />}
      </div>
    </dialog>
  );
}
