'use client';

import { useState } from 'react';
import { pt } from '@/lib/platform/i18n';
import type { AppLanguage } from '@/lib/types';
import { FEATURES, type Plan } from '@/lib/billing/plans';
import { ConfirmAction } from '../_components/confirm-action';
import { fieldCls } from '../_components/ui';
import { updatePlan, type PlanInput } from './actions';

export function PlanEditor({ lang, plan }: { lang: AppLanguage; plan: Plan }) {
  const [f, setF] = useState<PlanInput>({
    name: plan.name,
    name_fr: plan.name_fr,
    description: plan.description,
    description_fr: plan.description_fr,
    price_usd_month: plan.price_usd_month,
    price_usd_year: plan.price_usd_year,
    price_xaf_month: plan.price_xaf_month,
    price_xaf_year: plan.price_xaf_year,
    volunteers: plan.limits.volunteers,
    admins: plan.limits.admins,
    features: plan.features,
    is_active: plan.is_active,
  });
  const set = <K extends keyof PlanInput>(k: K, v: PlanInput[K]) => setF((p) => ({ ...p, [k]: v }));
  const num = (k: keyof PlanInput, label: string, step = '1') => (
    <label className="flex flex-col gap-1 text-xs font-medium text-muted">
      {label}
      <input
        type="number"
        min={0}
        step={step}
        value={(f[k] as number | null) ?? ''}
        onChange={(e) => set(k, (e.target.value === '' ? null : Number(e.target.value)) as never)}
        className={fieldCls}
        placeholder={k === 'volunteers' || k === 'admins' ? pt('plans.unlimited', lang) : undefined}
      />
    </label>
  );
  const txt = (k: 'name' | 'name_fr' | 'description' | 'description_fr', label: string, area = false) => (
    <label className="flex flex-col gap-1 text-xs font-medium text-muted">
      {label}
      {area ? (
        <textarea rows={2} value={f[k]} onChange={(e) => set(k, e.target.value)} className={fieldCls} />
      ) : (
        <input value={f[k]} onChange={(e) => set(k, e.target.value)} className={fieldCls} />
      )}
    </label>
  );

  return (
    <section className="rounded-xl border border-gray-100 bg-white p-5 shadow-card">
      <div className="flex items-center justify-between">
        <h2 className="font-mono text-sm font-bold uppercase text-ink">{plan.code}</h2>
        <label className="flex items-center gap-2 text-xs font-medium text-body">
          <input
            type="checkbox"
            checked={f.is_active}
            disabled={plan.code === 'free'}
            onChange={(e) => set('is_active', e.target.checked)}
          />
          {pt('plans.active', lang)}
        </label>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-3">
        {txt('name', pt('plans.name_en', lang))}
        {txt('name_fr', pt('plans.name_fr', lang))}
      </div>
      <div className="mt-3 grid gap-3">
        {txt('description', pt('plans.desc_en', lang), true)}
        {txt('description_fr', pt('plans.desc_fr', lang), true)}
      </div>
      <div className="mt-3 grid grid-cols-2 gap-3">
        {num('price_usd_month', pt('plans.usd_month', lang), '0.01')}
        {num('price_usd_year', pt('plans.usd_year', lang), '0.01')}
        {num('price_xaf_month', pt('plans.xaf_month', lang))}
        {num('price_xaf_year', pt('plans.xaf_year', lang))}
        {num('volunteers', pt('plans.limit_volunteers', lang))}
        {num('admins', pt('plans.limit_admins', lang))}
      </div>
      <fieldset className="mt-3">
        <legend className="text-xs font-medium text-muted">{pt('plans.features', lang)}</legend>
        <div className="mt-1 grid gap-1">
          {FEATURES.map((ft) => (
            <label key={ft} className="flex items-center gap-2 text-sm text-body">
              <input
                type="checkbox"
                checked={f.features.includes(ft)}
                onChange={(e) =>
                  set('features', e.target.checked ? [...f.features, ft] : f.features.filter((x) => x !== ft))
                }
              />
              {pt(`billing.feature.${ft}`, lang)}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="mt-4">
        <ConfirmAction
          lang={lang}
          label={pt('plans.save', lang)}
          title={pt('plans.save.title', lang).replace('{name}', f.name)}
          body={pt('plans.save.body', lang)}
          doneKey="plans.save.done"
          values={{ name: f.name }}
          run={(reason) => updatePlan(plan.code, f, reason)}
        />
      </div>
    </section>
  );
}
