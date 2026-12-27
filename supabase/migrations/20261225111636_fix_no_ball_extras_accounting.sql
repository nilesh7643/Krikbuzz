/*
# Fix extras accounting on no-balls

1. Changed function
- `krikbuzz_score_ball`: the innings extras total previously added the ENTIRE delivery total (runs off the bat + penalty) for no-balls. In cricket, runs scored off the bat on a no-ball belong to the batter — only the no-ball penalty run is an extra.
  - Before: extras += runs_off_bat + extra_runs for every wide/no_ball/bye/leg_bye.
  - After: extras += extra_runs only for no_ball (the penalty); wide/bye/leg_bye unchanged (their runs are entirely extras, and a wide's extra_runs already includes the penalty).

2. Notes
- Total team runs, legal-ball counting, over/prediction scoring and innings transitions are unchanged — this only corrects the extras column and scoreboard snapshot.
*/

CREATE OR REPLACE FUNCTION public.krikbuzz_score_ball(
  p_match_id text,
  p_delivery_type text,
  p_runs_off_bat integer,
  p_extra_runs integer,
  p_is_wicket boolean,
  p_wicket_type text,
  p_batter text,
  p_bowler text
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_match public.matches%ROWTYPE;
  v_innings public.innings%ROWTYPE;
  v_seq bigint;
  v_over_no integer;
  v_ball_in_over integer;
  v_is_legal boolean;
  v_total_runs integer;
  v_sb jsonb;
  v_new_runs integer;
  v_new_wickets integer;
  v_new_legal_balls integer;
  v_new_extras integer;
  v_over_complete boolean := false;
  v_innings_end boolean := false;
  v_match_end boolean := false;
  v_target integer;
  v_over_runs integer;
  v_commentary text;
  v_extra_type text;
BEGIN
  -- ---------- validation ----------
  IF p_delivery_type NOT IN ('legal','wide','no_ball','bye','leg_bye') THEN
    RAISE EXCEPTION 'invalid delivery_type %', p_delivery_type;
  END IF;
  IF p_runs_off_bat < 0 OR p_extra_runs < 0 THEN
    RAISE EXCEPTION 'runs must be non-negative';
  END IF;
  IF p_is_wicket AND p_wicket_type IS NOT NULL
     AND p_wicket_type NOT IN ('bowled','caught','lbw','run_out','stumped','hit_wicket') THEN
    RAISE EXCEPTION 'invalid wicket_type %', p_wicket_type;
  END IF;
  IF p_delivery_type = 'legal' THEN
    IF p_extra_runs <> 0 THEN
      RAISE EXCEPTION 'legal delivery cannot carry extra runs';
    END IF;
  ELSIF p_delivery_type = 'wide' THEN
    IF p_extra_runs < 1 THEN
      RAISE EXCEPTION 'wide requires at least 1 extra run';
    END IF;
    IF p_runs_off_bat <> 0 THEN
      RAISE EXCEPTION 'wide cannot have runs off the bat';
    END IF;
  ELSIF p_delivery_type = 'no_ball' THEN
    IF p_runs_off_bat < 0 THEN
      RAISE EXCEPTION 'runs off bat must be non-negative';
    END IF;
  ELSE
    IF p_extra_runs < 1 THEN
      RAISE EXCEPTION 'bye/leg_bye require at least 1 extra run';
    END IF;
    IF p_runs_off_bat <> 0 THEN
      RAISE EXCEPTION 'bye/leg_bye cannot have runs off the bat';
    END IF;
  END IF;
  IF p_is_wicket AND p_delivery_type IN ('wide','no_ball')
     AND p_wicket_type IS NOT NULL AND p_wicket_type NOT IN ('run_out','stumped') THEN
    RAISE EXCEPTION 'only run_out/stumped possible on wide/no_ball';
  END IF;

  -- ---------- load match + current innings ----------
  SELECT * INTO v_match FROM public.matches WHERE id = p_match_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'match % not found', p_match_id;
  END IF;

  SELECT * INTO v_innings FROM public.innings
  WHERE match_id = p_match_id AND innings_no = v_match.current_innings_no
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'no current innings for match %', p_match_id;
  END IF;
  IF v_innings.status <> 'live' THEN
    RAISE EXCEPTION 'innings % of match % is not live', v_innings.innings_no, p_match_id;
  END IF;

  -- ---------- classification ----------
  v_is_legal := p_delivery_type IN ('legal','bye','leg_bye');
  v_over_no := (v_innings.legal_balls / 6) + 1;
  v_ball_in_over := (v_innings.legal_balls % 6) + 1;
  v_total_runs := p_runs_off_bat + p_extra_runs;
  v_extra_type := CASE WHEN p_delivery_type IN ('wide','no_ball','bye','leg_bye') THEN p_delivery_type END;
  v_seq := public.krikbuzz_next_seq(p_match_id);

  -- ---------- commentary ----------
  IF p_is_wicket THEN
    v_commentary := 'OUT! ' || p_batter || ' ' || COALESCE(p_wicket_type, 'dismissed') || ' — ' || p_bowler || ' strikes!';
  ELSIF p_delivery_type = 'wide' THEN
    v_commentary := 'Wide called, extra run conceded.';
  ELSIF p_delivery_type = 'no_ball' THEN
    v_commentary := 'No ball! One run penalty and a free hit.';
  ELSIF p_delivery_type = 'bye' THEN
    v_commentary := 'Past the keeper — ' || p_extra_runs || ' bye' || CASE WHEN p_extra_runs > 1 THEN 's' ELSE '' END || '.';
  ELSIF p_delivery_type = 'leg_bye' THEN
    v_commentary := 'Off the pads — ' || p_extra_runs || ' leg bye' || CASE WHEN p_extra_runs > 1 THEN 's' ELSE '' END || '.';
  ELSIF p_runs_off_bat = 4 THEN
    v_commentary := 'FOUR! ' || p_batter || ' finds the gap beautifully.';
  ELSIF p_runs_off_bat = 6 THEN
    v_commentary := 'SIX! ' || p_batter || ' launches it into the stands!';
  ELSIF p_runs_off_bat = 0 THEN
    v_commentary := 'Dot ball, ' || p_bowler || ' keeps it tight.';
  ELSE
    v_commentary := p_batter || ' works it for ' || p_runs_off_bat || '.';
  END IF;

  -- ---------- apply to innings ----------
  v_new_runs := v_innings.runs + v_total_runs;
  -- Extras: wide/bye/leg_bye contribute their whole total (a wide's extra_runs already
  -- includes the penalty); a no-ball contributes ONLY its penalty, bat runs go to the batter.
  v_new_extras := v_innings.extras + (CASE
    WHEN p_delivery_type IN ('wide','bye','leg_bye') THEN v_total_runs
    WHEN p_delivery_type = 'no_ball' THEN p_extra_runs
    ELSE 0 END);
  v_new_legal_balls := v_innings.legal_balls + (CASE WHEN v_is_legal THEN 1 ELSE 0 END);
  v_new_wickets := v_innings.wickets + (CASE WHEN p_is_wicket THEN 1 ELSE 0 END);

  v_over_complete := v_is_legal AND (v_new_legal_balls % 6 = 0);

  -- ---------- innings / match end detection ----------
  IF v_match.current_innings_no = 1 THEN
    v_innings_end := (v_new_legal_balls >= v_match.total_overs * 6) OR (v_new_wickets >= 10);
  ELSE
    SELECT runs INTO v_target FROM public.innings
    WHERE match_id = p_match_id AND innings_no = 1;
    v_innings_end := (v_new_legal_balls >= v_match.total_overs * 6)
                  OR (v_new_wickets >= 10)
                  OR (v_new_runs > v_target);
  END IF;
  v_match_end := v_innings_end AND v_match.current_innings_no = 2;

  -- ---------- update innings ----------
  UPDATE public.innings SET
    runs = v_new_runs,
    wickets = v_new_wickets,
    legal_balls = v_new_legal_balls,
    extras = v_new_extras,
    status = CASE WHEN v_innings_end THEN 'completed' ELSE 'live' END
  WHERE id = v_innings.id;

  -- ---------- scoreboard snapshot ----------
  v_sb := jsonb_build_object(
    'match_id', p_match_id,
    'innings_no', v_innings.innings_no,
    'batting_team', v_innings.batting_team,
    'bowling_team', v_innings.bowling_team,
    'runs', v_new_runs,
    'wickets', v_new_wickets,
    'overs', (v_new_legal_balls / 6),
    'balls_this_over', (v_new_legal_balls % 6),
    'legal_balls', v_new_legal_balls,
    'extras', v_new_extras,
    'run_rate', CASE WHEN v_new_legal_balls > 0 THEN round((v_new_runs::numeric / v_new_legal_balls) * 6, 2) ELSE 0 END,
    'status', CASE WHEN v_match_end THEN 'match_completed' WHEN v_innings_end THEN 'innings_completed' ELSE 'live' END
  );

  -- ---------- persist the ball ----------
  INSERT INTO public.balls (
    match_id, innings_no, seq, over_no, ball_in_over, delivery_type,
    runs_off_bat, extra_runs, extra_type, is_wicket, wicket_type,
    batter, bowler, commentary, scoreboard
  ) VALUES (
    p_match_id, v_innings.innings_no, v_seq, v_over_no, v_ball_in_over, p_delivery_type,
    p_runs_off_bat, p_extra_runs, v_extra_type,
    p_is_wicket, p_wicket_type,
    p_batter, p_bowler, v_commentary, v_sb
  );

  -- ---------- commentary + events ----------
  INSERT INTO public.commentary (match_id, ball_seq, kind, answer)
  VALUES (p_match_id, v_seq, 'ball', v_commentary);

  IF p_is_wicket THEN
    INSERT INTO public.match_events (match_id, innings_no, ball_seq, event_type, payload)
    VALUES (p_match_id, v_innings.innings_no, v_seq, 'wicket',
      jsonb_build_object('batter', p_batter, 'bowler', p_bowler, 'wicket_type', p_wicket_type, 'scoreboard', v_sb));
  ELSIF p_runs_off_bat IN (4, 6) THEN
    INSERT INTO public.match_events (match_id, innings_no, ball_seq, event_type, payload)
    VALUES (p_match_id, v_innings.innings_no, v_seq, 'boundary',
      jsonb_build_object('runs', p_runs_off_bat, 'batter', p_batter, 'scoreboard', v_sb));
  END IF;

  -- ---------- over completion: score predictions (also on innings end) ----------
  IF v_over_complete THEN
    SELECT COALESCE(SUM(runs_off_bat + extra_runs), 0) INTO v_over_runs
    FROM public.balls
    WHERE match_id = p_match_id AND innings_no = v_innings.innings_no AND over_no = v_over_no;

    PERFORM public.krikbuzz_score_over_predictions(p_match_id, v_innings.innings_no, v_over_no, v_over_runs);

    INSERT INTO public.match_events (match_id, innings_no, ball_seq, event_type, payload)
    VALUES (p_match_id, v_innings.innings_no, v_seq, 'over_completed',
      jsonb_build_object('over_no', v_over_no, 'runs_in_over', v_over_runs, 'scoreboard', v_sb));
  END IF;

  -- ---------- transitions ----------
  IF v_innings_end AND NOT v_match_end THEN
    PERFORM public.krikbuzz_open_innings(p_match_id, 2, v_innings.bowling_team, v_innings.batting_team);
    UPDATE public.matches SET current_innings_no = 2 WHERE id = p_match_id;
    INSERT INTO public.match_events (match_id, innings_no, ball_seq, event_type, payload)
    VALUES (p_match_id, v_innings.innings_no, v_seq, 'innings_break',
      jsonb_build_object('target', v_new_runs + 1, 'scoreboard', v_sb));
  END IF;

  IF v_match_end THEN
    UPDATE public.matches SET status = 'completed' WHERE id = p_match_id;
    INSERT INTO public.match_events (match_id, innings_no, ball_seq, event_type, payload)
    VALUES (p_match_id, v_innings.innings_no, v_seq, 'match_completed',
      jsonb_build_object(
        'result', CASE
          WHEN v_new_runs > v_target THEN v_innings.batting_team || ' won by ' || (10 - v_new_wickets) || ' wickets'
          WHEN v_new_runs = v_target THEN 'match tied'
          ELSE v_innings.bowling_team || ' won by ' || ((SELECT runs FROM public.innings WHERE match_id = p_match_id AND innings_no = 1) - v_new_runs) || ' runs'
        END,
        'scoreboard', v_sb));
  END IF;

  -- ---------- pacing ----------
  UPDATE public.matches SET last_ball_at = now() WHERE id = p_match_id;

  RETURN v_sb;
END;
$$;
