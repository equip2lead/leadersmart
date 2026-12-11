'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Check, CreditCard, Gift, Loader2, Lock, Smartphone, X } from 'lucide-react';
import { cn } from '@/lib/cn';
import { t } from '@/lib/i18n';
import type { AppLanguage } from '@/lib/types';
import {
  FEATURES,
  formatMoney,
  planPrice,
  type Cycle,
  type Entitlements,
  type Plan,
  type PlanCode,
  type Provider,
  type SubStatus,
} from '@/lib/billing/plans';
import { checkMobileMoney, openCardPortal, startCardCheckout, startMobileMoney } from './actions';

export type PaymentRow = {
  id: string;
  created_at: string;
  provider: 'stripe' | 'pawapay';
  amount: number;
  currency: string;
  status: 'pending' | 'paid' | 'failed';
  plan_code: PlanCode;
  cycle: Cycle;
  period_start: string | null;
  period_end: string | null;
  failure_reason: string | null;
};

type SubView = {
  planCode: PlanCode;
  cycle: Cycle;
  status: SubStatus;
  provider: Provider;
  periodEnd: string | null;
  hasCardCustomer: boolean;
} | null;

const POLL_MS = 4000;
const POLL_MAX_MS = 3 * 60_000;

function fmtDate(iso: string | null, lang: AppLanguage) {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString(lang === 'fr' ? 'fr-FR' : 'en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function errText(code: string, lang: AppLanguage) {
  const key = `billing.err.${code}`;
  const s = t(key, lang);
  if (s !== key) return s;
  if (code.startsWith('momo_')) return t('billing.err.momo_rejected', lang);
  return t('billing.err.generic', lang);
}

export function BillingClient({
  lang,
  entitlements,
  subscription,
  plans,
  usage,
  payments,
  cardEnabled,
  momoEnabled,
  operators,
  checkout,
}: {
  lang: AppLanguage;
  entitlements: Entitlements;
  subscription: SubView;
  plans: Plan[];
  usage: { volunteers: number; admins: number };
  payments: PaymentRow[];
  cardEnabled: boolean;
  momoEnabled: boolean;
  operators: Array<{ provider: string; label: string; prefix: string }>;
  checkout: string | null;
}) {
  const router = useRouter();
  const complimentary = subscription?.status === 'complimentary';
  const [cycle, setCycle] = useState<Cycle>(subscription?.cycle ?? 'month');
  const [chosen, setChosen] = useState<PlanCode | null>(null);
  const [method, setMethod] = useState<'momo' | 'card'>(momoEnabled ? 'momo' : 'card');
  const [operator, setOperator] = useState(operators[0]?.provider ?? '');
  const [phone, setPhone] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [momoState, setMomoState] = useState<'idle' | 'waiting' | 'paid' | 'failed' | 'timeout'>('idle');
  const [pending, start] = useTransition();
  const pollRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (pollRef.current) clearTimeout(pollRef.current);
  }, []);

  const current = plans.find((p) => p.code === entitlements.planCode);
  const chosenPlan = plans.find((p) => p.code === chosen) ?? null;
  const planName = (p: Plan | undefined | null) => (p ? (lang === 'fr' ? p.name_fr : p.name) : '');
  const cardActive =
    subscription?.provider === 'stripe' && (subscription.status === 'active' || subscription.status === 'past_due');

  function poll(depositId: string, startedAt: number) {
    pollRef.current = setTimeout(async () => {
      const res = await checkMobileMoney(depositId).catch(() => null);
      if (res && res.ok && res.state === 'paid') {
        setMomoState('paid');
        router.refresh();
        return;
      }
      if (res && res.ok && res.state === 'failed') {
        setMomoState('failed');
        router.refresh();
        return;
      }
      if (Date.now() - startedAt > POLL_MAX_MS) {
        setMomoState('timeout');
        return;
      }
      poll(depositId, startedAt);
    }, POLL_MS);
  }

  function payMomo() {
    if (!chosen) return;
    setError(null);
    start(async () => {
      const res = await startMobileMoney({ planCode: chosen, cycle, provider: operator, phone });
      if (!res.ok) {
        setError(errText(res.error, lang));
        return;
      }
      setMomoState('waiting');
      poll(res.depositId, Date.now());
    });
  }

  function payCard() {
    if (!chosen) return;
    setError(null);
    start(async () => {
      const res = await startCardCheckout(chosen, cycle);
      if (!res.ok) {
        setError(errText(res.error, lang));
        return;
      }
      window.location.href = res.url;
    });
  }

  function portal() {
    setError(null);
    start(async () => {
      const res = await openCardPortal();
      if (!res.ok) {
        setError(errText(res.error, lang));
        return;
      }
      window.location.href = res.url;
    });
  }

  const statusKey = complimentary
    ? 'complimentary'
    : entitlements.isTrial
      ? 'trial'
      : entitlements.inGrace
        ? 'grace'
        : (subscription?.status ?? 'free');

  return (
    <div className="mt-6 space-y-6">
      {checkout && (
        <p
          role="status"
          className={cn(
            'rounded-xl px-4 py-3 text-sm',
            checkout === 'cancel' ? 'bg-gray-100 text-body' : 'bg-emerald-50 text-emerald-800',
          )}
        >
          {t(`billing.checkout.${checkout === 'cancel' ? 'cancel' : 'success'}`, lang)}
        </p>
      )}

      {/* Current plan */}
      <section className="card">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-muted">{t('billing.current_plan', lang)}</p>
            <p className="mt-1 text-2xl font-bold text-ink">{planName(current)}</p>
          </div>
          <span
            className={cn(
              'rounded-full px-3 py-1 text-xs font-bold',
              statusKey === 'complimentary' && 'bg-gold-warm-100 text-gold-warm-800',
              (statusKey === 'active' || statusKey === 'trial') && 'bg-emerald-50 text-emerald-700',
              (statusKey === 'past_due' || statusKey === 'grace') && 'bg-red-50 text-red-700',
              (statusKey === 'canceled' || statusKey === 'free') && 'bg-gray-100 text-body',
            )}
          >
            {t(`billing.status.${statusKey}`, lang)}
          </span>
        </div>

        {complimentary ? (
          <div className="mt-4 flex items-start gap-3 rounded-xl bg-gold-warm-50 p-4">
            <Gift className="mt-0.5 h-5 w-5 shrink-0 text-gold-warm-700" aria-hidden="true" />
            <div>
              <p className="font-semibold text-ink">{t('billing.complimentary.title', lang)}</p>
              <p className="mt-1 text-sm text-body">{t('billing.complimentary.body', lang)}</p>
            </div>
          </div>
        ) : (
          <div className="mt-3 space-y-1 text-sm text-body">
            {entitlements.periodEnd && (
              <p>
                {t(
                  entitlements.isTrial
                    ? 'billing.trial_ends'
                    : subscription?.provider === 'stripe' && subscription.status === 'active'
                      ? 'billing.renews_on'
                      : 'billing.paid_until',
                  lang,
                ).replace('{date}', fmtDate(entitlements.periodEnd, lang))}
              </p>
            )}
            {entitlements.inGrace && (
              <p className="font-medium text-red-700">
                {t('billing.grace_notice', lang).replace('{date}', fmtDate(entitlements.graceEndsAt, lang))}
              </p>
            )}
            {subscription?.provider === 'pawapay' && subscription.status === 'active' && (
              <p className="text-xs text-muted">{t('billing.momo_no_autorenew', lang)}</p>
            )}
          </div>
        )}

        <div className="mt-4 flex flex-wrap gap-4 text-sm">
          <Usage label={t('billing.usage.volunteers', lang)} used={usage.volunteers} limit={entitlements.limits.volunteers} lang={lang} />
          <Usage label={t('billing.usage.admins', lang)} used={usage.admins} limit={entitlements.limits.admins} lang={lang} />
        </div>

        {!complimentary && cardActive && cardEnabled && (
          <button type="button" onClick={portal} disabled={pending} className="btn-secondary mt-4 px-4 py-2">
            <CreditCard className="h-4 w-4" aria-hidden="true" />
            {t('billing.manage_card', lang)}
          </button>
        )}
      </section>

      {/* Plans */}
      {!complimentary && (
        <section>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-semibold text-ink">{t('billing.plans_title', lang)}</h2>
            <div role="group" className="inline-flex rounded-full border border-gray-200 bg-white p-1 text-sm">
              {(['month', 'year'] as const).map((c) => (
                <button
                  key={c}
                  type="button"
                  aria-pressed={cycle === c}
                  onClick={() => setCycle(c)}
                  className={cn(
                    'rounded-full px-4 py-1.5 font-semibold transition',
                    cycle === c ? 'bg-indigo-royal-700 text-white' : 'text-body hover:bg-gray-50',
                  )}
                >
                  {t(c === 'month' ? 'billing.monthly' : 'billing.yearly', lang)}
                  {c === 'year' && (
                    <span className={cn('ml-1.5 text-[11px]', cycle === c ? 'text-gold-warm-300' : 'text-emerald-700')}>
                      {t('billing.yearly_save', lang)}
                    </span>
                  )}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-4 grid gap-4 lg:grid-cols-3">
            {plans.map((p) => {
              const isCurrent = p.code === entitlements.planCode;
              const canRenew = isCurrent && !entitlements.isTrial && subscription?.cycle === cycle;
              return (
                <div
                  key={p.code}
                  className={cn(
                    'flex flex-col rounded-2xl border bg-white p-5 shadow-card',
                    chosen === p.code ? 'border-indigo-royal-500 ring-2 ring-indigo-royal-200' : 'border-gray-100',
                    p.code === 'pro' && chosen !== p.code && 'border-gold-warm-300',
                  )}
                >
                  <p className="text-lg font-bold text-ink">{planName(p)}</p>
                  <p className="mt-1 min-h-[2.5rem] text-sm text-body">{lang === 'fr' ? p.description_fr : p.description}</p>
                  <p className="mt-3 text-3xl font-extrabold text-ink">
                    {p.code === 'free' ? t('billing.free_price', lang) : formatMoney(planPrice(p, 'USD', cycle), 'USD', lang)}
                    {p.code !== 'free' && (
                      <span className="text-sm font-medium text-muted"> / {t(cycle === 'month' ? 'billing.per_month' : 'billing.per_year', lang)}</span>
                    )}
                  </p>
                  {p.code !== 'free' && (
                    <p className="text-sm text-body">
                      {t('billing.or', lang)} {formatMoney(planPrice(p, 'XAF', cycle), 'XAF', lang)} {t('billing.by_momo', lang)}
                    </p>
                  )}
                  <ul className="mt-4 flex-1 space-y-1.5 text-sm">
                    <li className="flex items-center gap-2 text-body">
                      <Check className="h-4 w-4 text-emerald-600" aria-hidden="true" />
                      {p.limits.volunteers === null
                        ? t('billing.limit.unlimited_volunteers', lang)
                        : t('billing.limit.volunteers', lang).replace('{n}', String(p.limits.volunteers))}
                    </li>
                    <li className="flex items-center gap-2 text-body">
                      <Check className="h-4 w-4 text-emerald-600" aria-hidden="true" />
                      {p.limits.admins === null
                        ? t('billing.limit.unlimited_admins', lang)
                        : t('billing.limit.admins_n', lang).replace('{n}', String(p.limits.admins))}
                    </li>
                    {FEATURES.map((f) => {
                      const has = p.features.includes(f);
                      return (
                        <li key={f} className={cn('flex items-center gap-2', has ? 'text-body' : 'text-muted line-through')}>
                          {has ? (
                            <Check className="h-4 w-4 text-emerald-600" aria-hidden="true" />
                          ) : (
                            <X className="h-4 w-4 text-gray-300" aria-hidden="true" />
                          )}
                          {t(`billing.feature.${f}`, lang)}
                        </li>
                      );
                    })}
                  </ul>
                  <div className="mt-5">
                    {p.code === 'free' ? (
                      <p className="text-center text-xs text-muted">{isCurrent ? t('billing.current', lang) : t('billing.free_note', lang)}</p>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setChosen(p.code);
                          setError(null);
                          setMomoState('idle');
                        }}
                        className={cn(
                          'w-full rounded-lg px-4 py-2.5 text-sm font-semibold transition',
                          chosen === p.code
                            ? 'bg-indigo-royal-700 text-white'
                            : 'border border-indigo-royal-200 text-indigo-royal-700 hover:bg-indigo-royal-50',
                        )}
                      >
                        {canRenew
                          ? t('billing.renew', lang)
                          : t('billing.choose', lang).replace('{plan}', planName(p))}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Payment method */}
      {!complimentary && chosenPlan && (
        <section className="card" aria-live="polite">
          <h2 className="text-base font-semibold text-ink">
            {t('billing.method.title', lang)
              .replace('{plan}', planName(chosenPlan))
              .replace('{cycle}', t(cycle === 'month' ? 'billing.monthly' : 'billing.yearly', lang).toLowerCase())}
          </h2>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            <MethodButton
              active={method === 'momo'}
              disabled={!momoEnabled}
              onClick={() => setMethod('momo')}
              icon={<Smartphone className="h-5 w-5" aria-hidden="true" />}
              title={t('billing.method.momo', lang)}
              sub={formatMoney(planPrice(chosenPlan, 'XAF', cycle), 'XAF', lang)}
              unavailable={t('billing.method.unavailable', lang)}
            />
            <MethodButton
              active={method === 'card'}
              disabled={!cardEnabled}
              onClick={() => setMethod('card')}
              icon={<CreditCard className="h-5 w-5" aria-hidden="true" />}
              title={t('billing.method.card', lang)}
              sub={formatMoney(planPrice(chosenPlan, 'USD', cycle), 'USD', lang)}
              unavailable={t('billing.method.unavailable', lang)}
            />
          </div>

          {method === 'momo' && momoEnabled && (
            <div className="mt-4 space-y-3">
              {momoState === 'waiting' ? (
                <div className="flex items-start gap-3 rounded-xl bg-indigo-royal-50 p-4 text-sm text-indigo-royal-800">
                  <Loader2 className="mt-0.5 h-5 w-5 shrink-0 animate-spin" aria-hidden="true" />
                  <span>{t('billing.momo.waiting', lang)}</span>
                </div>
              ) : momoState === 'paid' ? (
                <p className="rounded-xl bg-emerald-50 p-4 text-sm font-medium text-emerald-800">{t('billing.momo.paid', lang)}</p>
              ) : (
                <>
                  {momoState === 'failed' && (
                    <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{t('billing.momo.failed', lang)}</p>
                  )}
                  {momoState === 'timeout' && (
                    <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-800">{t('billing.momo.timeout', lang)}</p>
                  )}
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="block text-sm font-medium text-ink">
                      {t('billing.momo.operator', lang)}
                      <select value={operator} onChange={(e) => setOperator(e.target.value)} className="input mt-1.5">
                        {operators.map((o) => (
                          <option key={o.provider} value={o.provider}>
                            {o.label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="block text-sm font-medium text-ink">
                      {t('billing.momo.phone', lang)}
                      <input
                        type="tel"
                        inputMode="tel"
                        autoComplete="tel"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder={`+${operators.find((o) => o.provider === operator)?.prefix ?? ''} 6XX XX XX XX`}
                        className="input mt-1.5"
                      />
                    </label>
                  </div>
                  <button type="button" onClick={payMomo} disabled={pending || phone.trim().length < 8} className="btn-primary w-full sm:w-auto">
                    {pending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Lock className="h-4 w-4" aria-hidden="true" />}
                    {t('billing.momo.pay', lang).replace('{amount}', formatMoney(planPrice(chosenPlan, 'XAF', cycle), 'XAF', lang))}
                  </button>
                  <p className="text-xs text-muted">{t('billing.momo.hint', lang)}</p>
                </>
              )}
            </div>
          )}

          {method === 'card' && cardEnabled && (
            <div className="mt-4 space-y-3">
              <button type="button" onClick={payCard} disabled={pending} className="btn-primary w-full sm:w-auto">
                {pending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Lock className="h-4 w-4" aria-hidden="true" />}
                {t(cardActive ? 'billing.card.switch' : 'billing.card.continue', lang)}
              </button>
              <p className="text-xs text-muted">{t('billing.card.hint', lang)}</p>
            </div>
          )}

          {error && (
            <p role="alert" className="mt-3 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">
              {error}
            </p>
          )}
        </section>
      )}

      {/* History */}
      <section className="card">
        <h2 className="text-base font-semibold text-ink">{t('billing.history.title', lang)}</h2>
        {payments.length === 0 ? (
          <p className="mt-3 text-sm text-muted">{t('billing.history.empty', lang)}</p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wide text-muted">
                  <th className="py-2 pr-4">{t('billing.history.date', lang)}</th>
                  <th className="py-2 pr-4">{t('billing.history.plan', lang)}</th>
                  <th className="py-2 pr-4">{t('billing.history.method', lang)}</th>
                  <th className="py-2 pr-4">{t('billing.history.amount', lang)}</th>
                  <th className="py-2 pr-4">{t('billing.history.period', lang)}</th>
                  <th className="py-2">{t('billing.history.status', lang)}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {payments.map((p) => (
                  <tr key={p.id}>
                    <td className="whitespace-nowrap py-2 pr-4">{fmtDate(p.created_at, lang)}</td>
                    <td className="whitespace-nowrap py-2 pr-4">
                      {planName(plans.find((pl) => pl.code === p.plan_code)) || p.plan_code} ·{' '}
                      {t(p.cycle === 'month' ? 'billing.monthly' : 'billing.yearly', lang)}
                    </td>
                    <td className="whitespace-nowrap py-2 pr-4">
                      {t(p.provider === 'stripe' ? 'billing.method.card' : 'billing.method.momo', lang)}
                    </td>
                    <td className="whitespace-nowrap py-2 pr-4">{formatMoney(Number(p.amount), p.currency, lang)}</td>
                    <td className="whitespace-nowrap py-2 pr-4">
                      {p.period_start ? `${fmtDate(p.period_start, lang)} → ${fmtDate(p.period_end, lang)}` : '—'}
                    </td>
                    <td className="whitespace-nowrap py-2">
                      <span
                        className={cn(
                          'rounded-full px-2 py-0.5 text-xs font-semibold',
                          p.status === 'paid' && 'bg-emerald-50 text-emerald-700',
                          p.status === 'failed' && 'bg-red-50 text-red-700',
                          p.status === 'pending' && 'bg-gray-100 text-body',
                        )}
                      >
                        {t(`billing.payment.${p.status}`, lang)}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

function Usage({ label, used, limit, lang }: { label: string; used: number; limit: number | null; lang: AppLanguage }) {
  const over = limit !== null && used >= limit;
  return (
    <div className={cn('rounded-lg px-3 py-2', over ? 'bg-red-50 text-red-700' : 'bg-gray-50 text-body')}>
      <span className="font-semibold">{used}</span>
      {' / '}
      {limit === null ? t('billing.unlimited', lang) : limit} {label}
    </div>
  );
}

function MethodButton({
  active,
  disabled,
  onClick,
  icon,
  title,
  sub,
  unavailable,
}: {
  active: boolean;
  disabled: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  title: string;
  sub: string;
  unavailable: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={active}
      className={cn(
        'flex items-center gap-3 rounded-xl border p-4 text-left transition disabled:cursor-not-allowed disabled:opacity-50',
        active ? 'border-indigo-royal-500 bg-indigo-royal-50' : 'border-gray-200 hover:bg-gray-50',
      )}
    >
      <span className="text-indigo-royal-700">{icon}</span>
      <span>
        <span className="block text-sm font-semibold text-ink">{title}</span>
        <span className="block text-xs text-body">{disabled ? unavailable : sub}</span>
      </span>
    </button>
  );
}
