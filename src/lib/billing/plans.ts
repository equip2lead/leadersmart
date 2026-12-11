// Billing types and the one rule that turns a subscription row into the plan
// a church actually gets. Pure and client-safe: no database access here.

export const FEATURES = [
  'rotation',
  'events',
  'leader_development',
  'monthly_reports',
  'childrens_ministry',
  'whatsapp',
  'branches',
] as const;
export type Feature = (typeof FEATURES)[number];

export type PlanCode = 'free' | 'standard' | 'pro';
export type Cycle = 'month' | 'year';
export type SubStatus = 'active' | 'past_due' | 'canceled' | 'complimentary' | 'free';
export type Provider = 'stripe' | 'pawapay' | 'none';

/** null = unlimited */
export type Limits = { volunteers: number | null; admins: number | null };

export type Plan = {
  code: PlanCode;
  name: string;
  name_fr: string;
  description: string;
  description_fr: string;
  price_usd_month: number;
  price_usd_year: number;
  price_xaf_month: number;
  price_xaf_year: number;
  limits: Limits;
  features: Feature[];
  is_active: boolean;
  sort_order: number;
};

export type Subscription = {
  church_id: string;
  plan_code: PlanCode;
  cycle: Cycle;
  status: SubStatus;
  provider: Provider;
  current_period_end: string | null;
  past_due_since: string | null;
  stripe_customer_id: string | null;
  stripe_subscription_id: string | null;
};

/** After a paid period ends (or a payment fails), the plan is kept this long
    before the church falls back to Free. Data is never deleted. */
export const GRACE_DAYS = 7;
const DAY = 86_400_000;

export type Effective = {
  /** The plan whose features and limits apply right now. */
  planCode: PlanCode;
  /** True while running on borrowed time (expired/past_due, inside grace). */
  inGrace: boolean;
  /** When the grace window closes, if inGrace. */
  graceEndsAt: string | null;
  /** 14-day trial (active, provider none, with an end date). */
  isTrial: boolean;
};

/**
 * Which plan applies now:
 *  - complimentary          → its plan, forever
 *  - free                   → free
 *  - active / canceled      → its plan until current_period_end; paid
 *                             (stripe/pawapay) get GRACE_DAYS more; a trial
 *                             (provider none) does not
 *  - past_due               → its plan for GRACE_DAYS from when it went
 *                             past due (or from period end), then free
 */
export function effectivePlan(sub: Subscription | null, now = Date.now()): Effective {
  const none: Effective = { planCode: 'free', inGrace: false, graceEndsAt: null, isTrial: false };
  if (!sub) return none;
  if (sub.status === 'complimentary') return { ...none, planCode: sub.plan_code };
  if (sub.status === 'free') return none;

  const end = sub.current_period_end ? Date.parse(sub.current_period_end) : null;
  const isTrial = sub.provider === 'none' && sub.status === 'active' && end !== null;

  if (sub.status === 'past_due') {
    const from = sub.past_due_since ? Date.parse(sub.past_due_since) : (end ?? now);
    const graceEnd = from + GRACE_DAYS * DAY;
    return now < graceEnd
      ? { planCode: sub.plan_code, inGrace: true, graceEndsAt: new Date(graceEnd).toISOString(), isTrial: false }
      : none;
  }

  // active | canceled
  if (end === null) return { ...none, planCode: sub.plan_code };
  if (now < end) return { ...none, planCode: sub.plan_code, isTrial };
  if (sub.provider === 'none') return none; // trial over: no grace
  const graceEnd = end + GRACE_DAYS * DAY;
  return now < graceEnd
    ? { planCode: sub.plan_code, inGrace: true, graceEndsAt: new Date(graceEnd).toISOString(), isTrial: false }
    : none;
}

export function planPrice(plan: Plan, currency: 'USD' | 'XAF', cycle: Cycle): number {
  if (currency === 'USD') return cycle === 'month' ? Number(plan.price_usd_month) : Number(plan.price_usd_year);
  return cycle === 'month' ? plan.price_xaf_month : plan.price_xaf_year;
}

export function formatMoney(amount: number, currency: string, lang: 'en' | 'fr'): string {
  if (currency === 'XAF') {
    return `${new Intl.NumberFormat(lang === 'fr' ? 'fr-FR' : 'en-US').format(Math.round(amount))} XAF`;
  }
  return new Intl.NumberFormat(lang === 'fr' ? 'fr-FR' : 'en-US', {
    style: 'currency',
    currency,
    minimumFractionDigits: amount % 1 === 0 ? 0 : 2,
  }).format(amount);
}

/** What the UI and gates need, serialisable to client components. */
export type Entitlements = {
  planCode: PlanCode;
  features: Feature[];
  limits: Limits;
  status: SubStatus;
  inGrace: boolean;
  graceEndsAt: string | null;
  isTrial: boolean;
  periodEnd: string | null;
};

export function normalisePlan(row: Record<string, unknown>): Plan {
  const limits = (row.limits ?? {}) as Partial<Limits>;
  const features = Array.isArray(row.features) ? (row.features as string[]) : [];
  return {
    ...(row as unknown as Plan),
    price_usd_month: Number(row.price_usd_month ?? 0),
    price_usd_year: Number(row.price_usd_year ?? 0),
    price_xaf_month: Number(row.price_xaf_month ?? 0),
    price_xaf_year: Number(row.price_xaf_year ?? 0),
    limits: {
      volunteers: typeof limits.volunteers === 'number' ? limits.volunteers : null,
      admins: typeof limits.admins === 'number' ? limits.admins : null,
    },
    features: features.filter((f): f is Feature => (FEATURES as readonly string[]).includes(f)),
  };
}
