-- Public contact form submissions.
--
-- There is no support mailbox: /contact and the landing ContactDialog post
-- here (service role, from a server action) and email the operator via
-- Resend. RLS on with no policies — unreachable through the REST API for anon
-- and authenticated; read and updated only from /platform → Messages.

CREATE TABLE IF NOT EXISTS public.contact_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL CHECK (char_length(name) BETWEEN 1 AND 120),
  email TEXT NOT NULL CHECK (char_length(email) BETWEEN 3 AND 254),
  church TEXT CHECK (church IS NULL OR char_length(church) <= 160),
  phone TEXT CHECK (phone IS NULL OR char_length(phone) <= 40),
  topic TEXT NOT NULL CHECK (topic IN ('support', 'question', 'partnership', 'other')),
  message TEXT NOT NULL CHECK (char_length(message) BETWEEN 10 AND 5000),
  language TEXT NOT NULL DEFAULT 'en' CHECK (language IN ('en', 'fr')),
  page_url TEXT CHECK (page_url IS NULL OR char_length(page_url) <= 500),
  ip_hash TEXT,
  email_sent BOOLEAN NOT NULL DEFAULT false,
  handled BOOLEAN NOT NULL DEFAULT false,
  handled_at TIMESTAMPTZ,
  handled_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS contact_messages_created_at_idx
  ON public.contact_messages (created_at DESC);
-- Rate limiting looks up recent rows by ip_hash.
CREATE INDEX IF NOT EXISTS contact_messages_ip_recent_idx
  ON public.contact_messages (ip_hash, created_at DESC);

ALTER TABLE public.contact_messages ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.contact_messages FROM anon, authenticated;
