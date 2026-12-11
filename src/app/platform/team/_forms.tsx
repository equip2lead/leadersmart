'use client';

import { useState } from 'react';
import { pfill, pt } from '@/lib/platform/i18n';
import type { AppLanguage } from '@/lib/types';
import { ConfirmAction } from '../_components/confirm-action';
import { fieldCls } from '../_components/ui';
import { addPlatformAdmin, changePlatformRole, removePlatformAdmin } from './actions';

export function AddAdminForm({ lang }: { lang: AppLanguage }) {
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<'owner' | 'support'>('support');
  const v = { email: email.trim() || '…', role: pt(`role.${role}`, lang) };

  return (
    <div className="flex flex-wrap items-end gap-3">
      <label className="flex flex-col gap-1 text-xs font-medium text-muted">
        {pt('team.add.email', lang)}
        <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className={`${fieldCls} w-64`} />
      </label>
      <label className="flex flex-col gap-1 text-xs font-medium text-muted">
        {pt('team.add.role', lang)}
        <select value={role} onChange={(e) => setRole(e.target.value as 'owner' | 'support')} className={fieldCls}>
          <option value="support">{pt('role.support', lang)}</option>
          <option value="owner">{pt('role.owner', lang)}</option>
        </select>
      </label>
      <div className="w-32">
        <ConfirmAction
          lang={lang}
          label={pt('team.add.button', lang)}
          title={pfill('team.add.title', lang, v)}
          body={pt('team.add.body', lang)}
          doneKey="team.add.done"
          values={v}
          run={async (reason) => {
            const res = await addPlatformAdmin(email, role, reason);
            if (res.ok) setEmail('');
            return res;
          }}
        />
      </div>
    </div>
  );
}

export function MemberActions({
  lang,
  userId,
  email,
  role,
}: {
  lang: AppLanguage;
  userId: string;
  email: string;
  role: 'owner' | 'support';
}) {
  const next = role === 'owner' ? 'support' : 'owner';
  const v = { email, role: pt(`role.${next}`, lang) };
  return (
    <div className="flex gap-4">
      <ConfirmAction
        variant="link"
        lang={lang}
        label={pt(next === 'owner' ? 'team.make_owner' : 'team.make_support', lang)}
        title={pfill('team.change.title', lang, v)}
        body={pt('team.change.body', lang)}
        doneKey="team.change.done"
        values={v}
        run={(reason) => changePlatformRole(userId, next, reason)}
      />
      <ConfirmAction
        variant="link"
        lang={lang}
        destructive
        label={pt('team.remove', lang)}
        title={pfill('team.remove.title', lang, { email })}
        body={pt('team.remove.body', lang)}
        doneKey="team.remove.done"
        values={{ email }}
        run={(reason) => removePlatformAdmin(userId, reason)}
      />
    </div>
  );
}
