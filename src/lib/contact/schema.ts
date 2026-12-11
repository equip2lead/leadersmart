import { z } from 'zod';

// One schema for the contact form, imported by the client form (instant
// field errors) and the server action (the real check). Messages are i18n
// keys, resolved with t() wherever they are shown.

export const CONTACT_TOPICS = ['support', 'question', 'partnership', 'other'] as const;
export type ContactTopic = (typeof CONTACT_TOPICS)[number];

/** Submissions faster than this after the form rendered are treated as bots. */
export const MIN_FILL_MS = 3000;

export const contactSchema = z.object({
  name: z.string().trim().min(1, 'contact.err.name').max(120, 'contact.err.name'),
  email: z.string().trim().toLowerCase().max(254, 'contact.err.email').pipe(z.email('contact.err.email')),
  church: z.string().trim().max(160, 'contact.err.church').optional().default(''),
  phone: z
    .string()
    .trim()
    .max(40, 'contact.err.phone')
    .regex(/^[0-9+()\-.\s]*$/, 'contact.err.phone')
    .optional()
    .default(''),
  topic: z.enum(CONTACT_TOPICS, { message: 'contact.err.topic' }),
  message: z.string().trim().min(10, 'contact.err.message').max(5000, 'contact.err.message_long'),
});

export type ContactInput = z.input<typeof contactSchema>;
export type ContactData = z.output<typeof contactSchema>;

/** Everything the client sends: the fields, plus anti-abuse metadata. */
export type ContactSubmission = ContactInput & {
  /** Honeypot. Humans never see it; anything in it means a bot. */
  website?: string;
  /** Date.now() when the form rendered on the client. */
  renderedAt: number;
  language: 'en' | 'fr';
  pageUrl?: string;
};

export type ContactResult =
  | { ok: true }
  | { ok: false; error: 'invalid'; fieldErrors: Partial<Record<keyof ContactInput, string>> }
  | { ok: false; error: 'rate_limited' | 'too_fast' | 'server' };

/** First error key per field, from a failed safeParse. */
export function fieldErrorsOf(
  error: z.ZodError,
): Partial<Record<keyof ContactInput, string>> {
  const out: Partial<Record<keyof ContactInput, string>> = {};
  for (const issue of error.issues) {
    const k = issue.path[0] as keyof ContactInput | undefined;
    if (k && !out[k]) out[k] = issue.message;
  }
  return out;
}
