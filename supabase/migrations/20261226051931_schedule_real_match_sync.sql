/*
# Schedule the real-match sync every 5 minutes

1. Functions (service_role only)
- `krikbuzz_sync_schedule()` — creates the pg_cron job that POSTs to the deployed matches-sync edge function every 5 minutes. Reads the project URL from app_config (recorded by the sync function on its first run) and the service-role key from the vault-free env available to cron via the extensions schema... simplified: the job calls an in-database wrapper `krikbuzz_sync_via_net()` which performs the HTTP POST with pg_net using the stored project URL; the edge function is public (verify_jwt=false) so no key is required.
- `krikbuzz_sync_via_net()` — fires the POST asynchronously; response ignored (fire-and-forget).

2. Notes
- Keeps real matches/scores fresh (≤5 min stale) without any manual action, surviving restarts like the ball simulator.
*/

CREATE OR REPLACE FUNCTION public.krikbuzz_sync_via_net()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_url text;
BEGIN
  SELECT value INTO v_url FROM public.app_config WHERE key = 'project_url';
  IF v_url IS NULL OR v_url = '' THEN
    RETURN; -- sync function has not run yet; it records the URL on first run
  END IF;
  PERFORM net.http_post(url := v_url || '/functions/v1/matches-sync', headers := jsonb_build_object('Content-Type', 'application/json'), body := '{}'::jsonb);
END;
$$;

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

REVOKE EXECUTE ON FUNCTION public.krikbuzz_sync_via_net() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.krikbuzz_sync_schedule() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.krikbuzz_sync_via_net() TO service_role;
GRANT EXECUTE ON FUNCTION public.krikbuzz_sync_schedule() TO service_role;

GRANT ALL ON public.app_config TO service_role;
