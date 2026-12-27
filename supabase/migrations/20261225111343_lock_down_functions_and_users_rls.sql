/*
# Lock down function executability and enable RLS on users

1. Security changes
- Enables RLS on public.users (it had a policy but RLS was accidentally left off).
- Revokes EXECUTE on all internal engine/simulator SECURITY DEFINER functions from PUBLIC, anon and authenticated. Only service_role (the edge functions and pg_cron) may call them:
  krikbuzz_next_seq, krikbuzz_open_innings, krikbuzz_score_ball, krikbuzz_score_over_predictions,
  krikbuzz_sim_tick, krikbuzz_schedule_sim, krikbuzz_unschedule_sim.
- Grants EXECUTE on krikbuzz_leaderboard to anon + authenticated (it is a public read-only RPC used by the app).
- Confirms app_config and krikbuzz_ball_counters have no public grants (RLS on, service_role only).

2. Notes
- No data changes. The engine keeps working: all internal callers use the service role or run inside cron.
*/

ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;

REVOKE EXECUTE ON FUNCTION public.krikbuzz_next_seq(text) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.krikbuzz_open_innings(text, integer, text, text) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.krikbuzz_score_ball(text, text, integer, integer, boolean, text, text, text) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.krikbuzz_score_over_predictions(text, integer, integer, integer) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.krikbuzz_sim_tick(text) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.krikbuzz_schedule_sim(text) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.krikbuzz_unschedule_sim(text) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.krikbuzz_leaderboard(text) TO anon, authenticated;
