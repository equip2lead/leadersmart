'use client';

import { useEffect } from 'react';
import { createClient } from '@/lib/supabase/client';

// Landing for implicit-flow email links (see /auth/confirm). Reads the session
// from the URL fragment, stores it via the normal browser client (cookies), and
// continues to `next`. Anything else goes to the existing error.
export default function AuthRecoveryPage() {
  useEffect(() => {
    const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    const accessToken = hash.get('access_token');
    const refreshToken = hash.get('refresh_token');
    const nextRaw = new URLSearchParams(window.location.search).get('next') ?? '/dashboard';
    const next = nextRaw.startsWith('/') && !nextRaw.startsWith('//') ? nextRaw : '/dashboard';

    if (!accessToken || !refreshToken) {
      const err = hash.get('error_description');
      window.location.replace(
        err
          ? `/login?error=confirmation_failed&reason=${encodeURIComponent(err)}`
          : '/login?error=missing_confirmation_params',
      );
      return;
    }

    const supabase = createClient();
    supabase.auth
      .setSession({ access_token: accessToken, refresh_token: refreshToken })
      .then(({ error }) => {
        // Drop the tokens from the address bar and history either way.
        window.history.replaceState(null, '', window.location.pathname);
        window.location.replace(
          error
            ? `/login?error=confirmation_failed&reason=${encodeURIComponent(error.message)}`
            : next,
        );
      });
  }, []);

  return (
    <main className="flex min-h-screen items-center justify-center bg-gray-50 px-4">
      <p className="text-sm text-muted">…</p>
    </main>
  );
}
