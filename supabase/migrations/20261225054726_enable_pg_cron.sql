/*
# Enable pg_cron scheduler

1. Extensions
- Installs `pg_cron` (in pg_catalog, per Supabase convention) so the Krikbuzz demo simulator can tick every second from the database itself.
- Grants usage on the `cron` schema to postgres/service role so scheduled jobs can be managed.
*/

CREATE EXTENSION IF NOT EXISTS pg_cron WITH SCHEMA pg_catalog;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    EXECUTE 'GRANT USAGE ON SCHEMA cron TO service_role';
  END IF;
END $$;
