'use client';

import { pfill, pt } from '@/lib/platform/i18n';
import type { AppLanguage } from '@/lib/types';
import { ConfirmAction } from '../_components/confirm-action';
import { sendPasswordReset, setLoginDisabled } from './actions';

export function UserActions({
  lang,
  userId,
  email,
  banned,
  canBan,
}: {
  lang: AppLanguage;
  userId: string;
  email: string;
  banned: boolean;
  canBan: boolean;
}) {
  const v = { email };
  return (
    <div className="flex flex-col items-start gap-1.5">
      <ConfirmAction
        variant="link"
        lang={lang}
        label={pt('users.reset', lang)}
        title={pfill('users.reset.title', lang, v)}
        body={pt('users.reset.body', lang)}
        doneKey="users.reset.done"
        values={v}
        run={(reason) => sendPasswordReset(userId, reason)}
      />
      {canBan && (
        <ConfirmAction
          variant="link"
          lang={lang}
          label={pt(banned ? 'users.enable' : 'users.disable', lang)}
          title={pfill(banned ? 'users.enable.title' : 'users.disable.title', lang, v)}
          body={pt(banned ? 'users.enable.body' : 'users.disable.body', lang)}
          doneKey={banned ? 'users.enable.done' : 'users.disable.done'}
          values={v}
          destructive={!banned}
          run={(reason) => setLoginDisabled(userId, !banned, reason)}
        />
      )}
    </div>
  );
}
