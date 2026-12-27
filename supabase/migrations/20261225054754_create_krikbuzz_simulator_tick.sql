/*
# Krikbuzz Live — simulator tick + leaderboard functions

1. Functions
- `krikbuzz_sim_tick(p_match_id text)` — one simulator step, called by pg_cron every second:
  - Loads the match row FOR UPDATE (skips gracefully if overlapping ticks, match not live, or simulator disabled).
  - Respects per-match pacing: bowls only when at least min_ball_interval_ms (3000ms) passed since last_ball_at — a 1-second cron yields one ball every ~3 seconds.
  - No in-memory state: pacing from matches.last_ball_at, next seq from krikbuzz_ball_counters — survives restarts, continues automatically.
  - Weighted realistic outcomes: dot/single/two/three/four/six/wicket/wide/no-ball.
  - Calls krikbuzz_score_ball in the same transaction so scoring + persistence + events are atomic.
- `krikbuzz_leaderboard(p_match_id text)` — per-fan totals: total points, correct-bucket overs, overs predicted, ranked.

2. Scheduler helpers
- `krikbuzz_schedule_sim(p_match_id text)` — creates the pg_cron job ticking this match every second (idempotent).
- `krikbuzz_unschedule_sim(p_match_id text)` — removes the job.
- Both are SECURITY DEFINER, invoked by the admin-only API via service role.
*/

-- ==========================================================
-- leaderboard
-- ==========================================================
CREATE OR REPLACE FUNCTION public.krikbuzz_leaderboard(p_match_id text)
RETURNS TABLE (
  user_id uuid,
  display_name text,
  total_points bigint,
  correct_overs bigint,
  overs_predicted bigint
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p.user_id,
         MAX(u.display_name) AS display_name,
         COALESCE(SUM(p.points), 0)::bigint AS total_points,
         COUNT(*) FILTER (WHERE p.points = 10)::bigint AS correct_overs,
         COUNT(*)::bigint AS overs_predicted
  FROM public.predictions p
  JOIN public.users u ON u.id = p.user_id
  WHERE p.match_id = p_match_id
  GROUP BY p.user_id
  ORDER BY total_points DESC, correct_overs DESC, overs_predicted ASC, display_name ASC;
$$;

REVOKE EXECUTE ON FUNCTION public.krikbuzz_leaderboard(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.krikbuzz_leaderboard(text) TO service_role;

-- ==========================================================
-- simulator tick
-- ==========================================================
CREATE OR REPLACE FUNCTION public.krikbuzz_sim_tick(p_match_id text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_match public.matches%ROWTYPE;
  v_innings public.innings%ROWTYPE;
  v_roll integer;
  v_batter text;
  v_bowler text;
  v_dt text;
  v_rob integer := 0;
  v_er integer := 0;
  v_wicket boolean := false;
  v_wtype text := NULL;
  v_over_in_innings integer;
  v_since_ms double precision;
BEGIN
  SELECT * INTO v_match FROM public.matches
  WHERE id = p_match_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('bowled', false, 'reason', 'match_not_found');
  END IF;

  IF v_match.status <> 'live' OR NOT v_match.simulator_enabled THEN
    RETURN jsonb_build_object('bowled', false, 'reason', 'match_not_active');
  END IF;

  IF v_match.last_ball_at IS NOT NULL THEN
    v_since_ms := EXTRACT(EPOCH FROM (now() - v_match.last_ball_at)) * 1000;
    IF v_since_ms < v_match.min_ball_interval_ms THEN
      RETURN jsonb_build_object('bowled', false, 'reason', 'pacing');
    END IF;
  END IF;

  SELECT * INTO v_innings FROM public.innings
  WHERE match_id = p_match_id AND innings_no = v_match.current_innings_no;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('bowled', false, 'reason', 'no_current_innings');
  END IF;

  v_over_in_innings := (v_innings.legal_balls / 6) + 1;

  v_batter := 'Batter ' || ((v_innings.wickets % 10) + 1);
  v_bowler := v_innings.bowling_team || ' Bowler ' || (((v_over_in_innings - 1) % 11) + 1);

  v_roll := floor(random() * 1000);
  IF v_roll < 380 THEN          -- 38.0% dot
    v_dt := 'legal'; v_rob := 0;
  ELSIF v_roll < 620 THEN       -- 24.0% single
    v_dt := 'legal'; v_rob := 1;
  ELSIF v_roll < 730 THEN       -- 11.0% two
    v_dt := 'legal'; v_rob := 2;
  ELSIF v_roll < 790 THEN       -- 6.0% three
    v_dt := 'legal'; v_rob := 3;
  ELSIF v_roll < 900 THEN       -- 11.0% four
    v_dt := 'legal'; v_rob := 4;
  ELSIF v_roll < 955 THEN       -- 5.5% six
    v_dt := 'legal'; v_rob := 6;
  ELSIF v_roll < 985 THEN       -- 3.0% wicket
    v_dt := 'legal'; v_wicket := true;
    v_wtype := (ARRAY['bowled','caught','lbw','run_out'])[floor(random() * 4 + 1)];
  ELSIF v_roll < 995 THEN       -- 1.0% wide
    v_dt := 'wide'; v_er := 1;
  ELSE                          -- 1.5% no-ball
    v_dt := 'no_ball'; v_er := 1;
  END IF;

  PERFORM public.krikbuzz_score_ball(
    p_match_id, v_dt, v_rob, v_er, v_wicket, v_wtype, v_batter, v_bowler
  );

  RETURN jsonb_build_object(
    'bowled', true,
    'seq', (SELECT last_seq FROM public.krikbuzz_ball_counters WHERE match_id = p_match_id)
  );
END;
$$;

-- ==========================================================
-- scheduler helpers
-- ==========================================================
CREATE OR REPLACE FUNCTION public.krikbuzz_schedule_sim(p_match_id text)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_catalog
AS $fn$
DECLARE
  v_job_name text := 'krikbuzz_sim_' || p_match_id;
  v_cmd text;
BEGIN
  PERFORM cron.unschedule(jobname) FROM cron.job WHERE jobname = v_job_name;

  v_cmd := 'SELECT public.krikbuzz_sim_tick(' || quote_literal(p_match_id) || ');';

  PERFORM cron.schedule(v_job_name, '1 seconds', v_cmd);

  RETURN v_job_name;
END;
$fn$;

CREATE OR REPLACE FUNCTION public.krikbuzz_unschedule_sim(p_match_id text)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_catalog
AS $fn$
DECLARE
  v_job_name text := 'krikbuzz_sim_' || p_match_id;
BEGIN
  PERFORM cron.unschedule(jobname) FROM cron.job WHERE jobname = v_job_name;
  RETURN v_job_name;
END;
$fn$;
