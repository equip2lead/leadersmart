-- Pin search_path on the two platform trigger functions (Supabase lint 0011).
ALTER FUNCTION public.platform_audit_log_immutable() SET search_path = public, pg_temp;
ALTER FUNCTION public.churches_guard_status() SET search_path = public, pg_temp;
