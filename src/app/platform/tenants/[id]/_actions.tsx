'use client';

import { pfill, pt } from '@/lib/platform/i18n';
import type { AppLanguage } from '@/lib/types';
import { ConfirmAction } from '../../_components/confirm-action';
import { purgeTenantTestData, setTenantSuspended } from '../actions';

/** Rendered only for platform owners (the page decides); the actions
    re-check on the server regardless. */
export function TenantActions({
  lang,
  tenantId,
  name,
  suspended,
}: {
  lang: AppLanguage;
  tenantId: string;
  name: string;
  suspended: boolean;
}) {
  const v = { name };
  return (
    <div className="mt-3 space-y-2">
      {/* One component in one slot for both states, so its state (and the
          toast it raises) survives the swap after refresh. */}
      <ConfirmAction
        lang={lang}
        label={pt(suspended ? 'action.unsuspend' : 'action.suspend', lang)}
        title={pfill(suspended ? 'action.unsuspend.title' : 'action.suspend.title', lang, v)}
        body={pt(suspended ? 'action.unsuspend.body' : 'action.suspend.body', lang)}
        doneKey={suspended ? 'action.unsuspend.done' : 'action.suspend.done'}
        values={v}
        destructive={!suspended}
        run={(reason) => setTenantSuspended(tenantId, !suspended, reason)}
      />
      <ConfirmAction
        lang={lang}
        label={pt('action.purge', lang)}
        title={pfill('action.purge.title', lang, v)}
        body={pt('action.purge.body', lang)}
        doneKey="action.purge.done"
        values={v}
        destructive
        run={(reason) => purgeTenantTestData(tenantId, reason)}
      />
    </div>
  );
}
