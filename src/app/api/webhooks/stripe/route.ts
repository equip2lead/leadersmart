import { NextResponse, type NextRequest } from 'next/server';
import { getStripe, handleStripeEvent, stripeConfigured } from '@/lib/billing/stripe';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Stripe webhook. The signature is verified against the raw body with
// STRIPE_WEBHOOK_SECRET before anything is read; unsigned or tampered
// requests get 400 and change nothing. Handlers are idempotent (payments are
// unique on the invoice id; subscription sync is a mirror of Stripe's state),
// so Stripe's retries are harmless.
export async function POST(request: NextRequest) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!stripeConfigured() || !secret) {
    console.error('[stripe] webhook received but STRIPE_SECRET_KEY / STRIPE_WEBHOOK_SECRET not set');
    return new NextResponse('Not configured', { status: 503 });
  }
  const signature = request.headers.get('stripe-signature');
  if (!signature) return new NextResponse('Missing signature', { status: 400 });

  const body = await request.text();
  let event;
  try {
    event = getStripe().webhooks.constructEvent(body, signature, secret);
  } catch (e) {
    console.warn('[stripe] bad webhook signature', (e as Error).message);
    return new NextResponse('Bad signature', { status: 400 });
  }

  try {
    await handleStripeEvent(event);
  } catch (e) {
    // 500 → Stripe retries later.
    console.error('[stripe] webhook handler failed', event.type, event.id, e);
    return new NextResponse('Handler error', { status: 500 });
  }
  return NextResponse.json({ received: true });
}
