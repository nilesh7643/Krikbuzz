/*
# Sync lock helpers for the real-match sync

1. Functions (service_role only)
- `krikbuzz_try_sync_lock()` — grabs a Postgres advisory lock (session-scoped, auto-released on disconnect) if free; returns true if acquired.
- `krikbuzz_release_sync_lock()` — releases it.

2. Notes
- Keeps concurrent cron + manual syncs from double-writing matches/live_scores.
*/

CREATE OR REPLACE FUNCTION public.krikbuzz_try_sync_lock()
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN pg_try_advisory_lock(918273645);
END;
$$;

CREATE OR REPLACE FUNCTION public.krikbuzz_release_sync_lock()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM pg_advisory_unlock(918273645);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.krikbuzz_try_sync_lock() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.krikbuzz_release_sync_lock() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.krikbuzz_try_sync_lock() TO service_role;
GRANT EXECUTE ON FUNCTION public.krikbuzz_release_sync_lock() TO service_role;
