import { NextResponse, type NextRequest } from 'next/server';
import { finalizeDeposit, pawapayConfigured } from '@/lib/billing/pawapay';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// pawaPay deposit callback. The payload is NOT trusted: only its depositId is
// read, and finalizeDeposit() re-fetches that deposit from pawaPay's API with
// our token before changing anything. A forged callback can at most make us
// ask pawaPay about a deposit; it cannot mark one paid. Idempotent on
// depositId (pending → paid happens once).
export async function POST(request: NextRequest) {
  if (!pawapayConfigured()) return new NextResponse('Not configured', { status: 503 });
  let depositId: unknown = null;
  try {
    depositId = ((await request.json()) as { depositId?: unknown })?.depositId;
  } catch {
    return new NextResponse('Bad request', { status: 400 });
  }
  if (typeof depositId !== 'string' || !/^[0-9a-f-]{36}$/i.test(depositId)) {
    return new NextResponse('Bad request', { status: 400 });
  }
  try {
    const state = await finalizeDeposit(depositId);
    return NextResponse.json({ received: true, state });
  } catch (e) {
    console.error('[pawapay] callback handling failed', depositId, e);
    return new NextResponse('Handler error', { status: 500 });
  }
}
