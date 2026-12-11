'use client';

import { useState } from 'react';
import { pfill, pt } from '@/lib/platform/i18n';
import type { AppLanguage } from '@/lib/types';
import { ConfirmAction } from '../../_components/confirm-action';
import { fieldCls } from '../../_components/ui';
import { changeTenantPlan, extendTenantPeriod, setComplimentary } from '../billing-actions';

/** Owner-only billing overrides on the tenant detail page. */
export function TenantBillingActions({ lang, tenantId, name }: { lang: AppLanguage; tenantId: string; name: string }) {
  const [plan, setPlan] = useState<'free' | 'standard' | 'pro'>('pro');
  const [days, setDays] = useState(30);
  const v = { name, plan: plan.toUpperCase(), days };
  return (
    <div className="mt-3 space-y-3">
      <label className="flex flex-col gap-1 text-xs font-medium text-muted">
        {pt('billing.plan', lang)}
        <select value={plan} onChange={(e) => setPlan(e.target.value as typeof plan)} className={fieldCls}>
          <option value="free">Free</option>
          <option value="standard">Standard</option>
          <option value="pro">Pro</option>
        </select>
      </label>
      <ConfirmAction
        lang={lang}
        label={pt('billing.action.change_plan', lang)}
        title={pfill('billing.action.change_plan.title', lang, v)}
        body={pt('billing.action.change_plan.body', lang)}
        doneKey="billing.action.done"
        values={v}
        run={(reason) => changeTenantPlan(tenantId, plan, reason)}
      />
      <ConfirmAction
        lang={lang}
        label={pt('billing.action.complimentary', lang)}
        title={pfill('billing.action.complimentary.title', lang, v)}
        body={pt('billing.action.complimentary.body', lang)}
        doneKey="billing.action.done"
        values={v}
        run={(reason) => setComplimentary(tenantId, plan === 'free' ? 'pro' : plan, reason)}
      />
      <div className="flex items-end gap-2">
        <label className="flex w-24 flex-col gap-1 text-xs font-medium text-muted">
          {pt('billing.days', lang)}
          <input
            type="number"
            min={1}
            max={730}
            value={days}
            onChange={(e) => setDays(Number(e.target.value))}
            className={fieldCls}
          />
        </label>
        <div className="flex-1">
          <ConfirmAction
            lang={lang}
            label={pt('billing.action.extend', lang)}
            title={pfill('billing.action.extend.title', lang, v)}
            body={pt('billing.action.extend.body', lang)}
            doneKey="billing.action.done"
            values={v}
            run={(reason) => extendTenantPeriod(tenantId, days, reason)}
          />
        </div>
      </div>
    </div>
  );
}
