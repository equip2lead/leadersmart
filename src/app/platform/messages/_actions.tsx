'use client';

import { pt } from '@/lib/platform/i18n';
import type { AppLanguage } from '@/lib/types';
import { ConfirmAction } from '../_components/confirm-action';
import { setMessageHandled } from './actions';

export function MessageActions({
  lang,
  id,
  handled,
  email,
}: {
  lang: AppLanguage;
  id: string;
  handled: boolean;
  email: string;
}) {
  return (
    <ConfirmAction
      variant="link"
      reasonOptional
      lang={lang}
      label={pt(handled ? 'messages.mark_open' : 'messages.mark_handled', lang)}
      title={`${pt(handled ? 'messages.mark_open' : 'messages.mark_handled', lang)} · ${email}`}
      body=""
      doneKey={handled ? 'messages.open.done' : 'messages.handled.done'}
      values={{ email }}
      run={(note) => setMessageHandled(id, !handled, note)}
    />
  );
}
