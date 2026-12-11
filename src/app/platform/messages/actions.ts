'use server';

import { revalidatePath } from 'next/cache';
import { createAdminClient } from '@/lib/supabase/admin';
import { logPlatformAction } from '@/lib/platform/audit';
import {
  PlatformActionError,
  isUuid,
  runPlatformAction,
  type PlatformActionResult,
} from '@/lib/platform/action';

// Triage of contact-form messages. Open to support admins as well as owners:
// answering these is support work, and the change is a reversible flag on a
// row that nobody but the platform can see. Audit-logged like everything else.
export async function setMessageHandled(
  id: string,
  handled: boolean,
  note: string,
): Promise<PlatformActionResult> {
  return runPlatformAction(
    'support',
    note,
    async (me, why) => {
      if (!isUuid(id)) throw new PlatformActionError('error.not_found');
      const admin = createAdminClient();
      const { data: msg } = await admin
        .from('contact_messages')
        .select('id, email, topic')
        .eq('id', id)
        .maybeSingle();
      if (!msg) throw new PlatformActionError('error.not_found');

      const { error } = await admin
        .from('contact_messages')
        .update(
          handled
            ? { handled: true, handled_at: new Date().toISOString(), handled_by: me.userId }
            : { handled: false, handled_at: null, handled_by: null },
        )
        .eq('id', id);
      if (error) throw error;

      await logPlatformAction(me, {
        action: handled ? 'contact.mark_handled' : 'contact.mark_unhandled',
        targetType: 'contact_message',
        targetId: id,
        targetLabel: msg.email as string,
        reason: why || undefined,
        details: { topic: msg.topic },
      });
      revalidatePath('/platform/messages');
      return { ok: true };
    },
    { reasonOptional: true },
  );
}
