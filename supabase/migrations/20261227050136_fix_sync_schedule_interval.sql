/*
# Fix the real-sync cron schedule interval

1. Changes
- `krikbuzz_sync_schedule()` recreated: pg_cron rejects '5 minutes' / '300 seconds' as intervals (only '[1-59] seconds' is valid), so the job now uses a '59 seconds' schedule. Extra ticks are harmless: the sync is idempotent and guarded by an advisory lock, and scores stay fresher as a bonus.
- No table or policy changes.

2. Notes
- The job no-ops (via krikbuzz_sync_via_net) until the matches-sync function records the project URL in app_config on its first run; opening the app triggers that via /api/live.
*/

CREATE OR REPLACE FUNCTION public.krikbuzz_sync_schedule()
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_catalog
AS $fn$
DECLARE
  v_job_name text := 'krikbuzz_real_sync';
BEGIN
  PERFORM cron.unschedule(jobname) FROM cron.job WHERE jobname = v_job_name;
  PERFORM cron.schedule(v_job_name, '59 seconds', $cmd$SELECT public.krikbuzz_sync_via_net();$cmd$);
  RETURN v_job_name;
END;
$fn$;

REVOKE EXECUTE ON FUNCTION public.krikbuzz_sync_schedule() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.krikbuzz_sync_schedule() TO service_role;
