'use client';

import { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { cn } from '@/lib/cn';

type Toast = { ok: boolean; text: string };

/** Listens for `platform-toast` events from ConfirmAction / forms. */
export function ToastHost() {
  const [toast, setToast] = useState<Toast | null>(null);

  useEffect(() => {
    const onToast = (e: Event) => setToast((e as CustomEvent<Toast>).detail);
    window.addEventListener('platform-toast', onToast);
    return () => window.removeEventListener('platform-toast', onToast);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 6000);
    return () => clearTimeout(id);
  }, [toast]);

  if (!toast) return null;
  return (
    <div
      role="status"
      className={cn(
        'fixed bottom-4 right-4 z-50 flex max-w-sm items-start gap-2 rounded-xl px-4 py-3 text-sm text-white shadow-lg',
        toast.ok ? 'bg-emerald-600' : 'bg-red-600',
      )}
    >
      {toast.ok ? (
        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      ) : (
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      )}
      <span>{toast.text}</span>
    </div>
  );
}
