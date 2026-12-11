-- At least one platform owner must always exist once one has been seeded.
--
-- The app refuses to remove or demote the last owner, but two owners removing
-- each other at the same moment would both pass that check. This makes the
-- rule a property of the table. Row-level and AFTER, so it sees the result of
-- the statement; the advisory lock serialises concurrent changes.

CREATE OR REPLACE FUNCTION public.platform_admins_keep_an_owner()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  IF OLD.role = 'owner' AND (TG_OP = 'DELETE' OR NEW.role <> 'owner') THEN
    PERFORM pg_advisory_xact_lock(hashtext('platform_admins_owner'));
    IF NOT EXISTS (SELECT 1 FROM platform_admins WHERE role = 'owner') THEN
      RAISE EXCEPTION 'platform_admins: cannot remove the last owner';
    END IF;
  END IF;
  RETURN NULL;
END
$$;

DROP TRIGGER IF EXISTS platform_admins_keep_an_owner ON public.platform_admins;
CREATE TRIGGER platform_admins_keep_an_owner
  AFTER UPDATE OR DELETE ON public.platform_admins
  FOR EACH ROW EXECUTE FUNCTION public.platform_admins_keep_an_owner();

REVOKE ALL ON FUNCTION public.platform_admins_keep_an_owner() FROM PUBLIC, anon, authenticated;
