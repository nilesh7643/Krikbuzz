/*
# Krikbuzz Live — schema fixes and remaining tables

1. Fixes
- users: removes an erroneous UNIQUE constraint on created_at (uniqueness belongs on email only).
- app_config: removes placeholder columns and adds the real `value` column (key/value secret store).

2. New Tables
- `matches` — cricket matches; `id` is a human-readable key ('demo'). Tracks status, current innings, overs, simulator toggle and 3-second pacing timestamp.
- `innings` — per-innings totals; UNIQUE (match_id, innings_no).
- `balls` — every delivery, permanently persisted. `seq` is per-match increasing, UNIQUE (match_id, seq) makes duplicate sequence numbers impossible. Includes commentary and a scoreboard snapshot.
- `predictions` — one per fan per over via UNIQUE (match_id, innings_no, over_no, user_id); buckets '0-5','6-10','11+'; points filled server-side.
- `chat_messages`, `commentary` (ball lines + Q&A), `match_events`.

3. Indexes
- Ordered replay and over-scoring indexes as described in the schema.

4. Security
- RLS on all tables; public read for live match data (intentionally public); owner-scoped users/predictions; service_role full grants + sequence USAGE; no anon writes (all writes go through the API).
*/

ALTER TABLE public.users DROP CONSTRAINT IF EXISTS users_created_at_key;

DROP TABLE IF EXISTS public.app_config;
CREATE TABLE public.app_config (
  key text PRIMARY KEY,
  value text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.matches (
  id text PRIMARY KEY,
  name text NOT NULL,
  team_a text NOT NULL,
  team_b text NOT NULL,
  total_overs integer NOT NULL DEFAULT 20 CHECK (total_overs > 0),
  status text NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled','live','completed')),
  current_innings_no integer NOT NULL DEFAULT 0,
  simulator_enabled boolean NOT NULL DEFAULT false,
  min_ball_interval_ms integer NOT NULL DEFAULT 3000,
  last_ball_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.innings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id text NOT NULL REFERENCES public.matches(id) ON DELETE CASCADE,
  innings_no integer NOT NULL CHECK (innings_no > 0),
  batting_team text NOT NULL,
  bowling_team text NOT NULL,
  runs integer NOT NULL DEFAULT 0,
  wickets integer NOT NULL DEFAULT 0,
  legal_balls integer NOT NULL DEFAULT 0,
  extras integer NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'live' CHECK (status IN ('live','completed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (match_id, innings_no)
);

CREATE TABLE public.balls (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  match_id text NOT NULL REFERENCES public.matches(id) ON DELETE CASCADE,
  innings_no integer NOT NULL,
  seq bigint NOT NULL,
  over_no integer NOT NULL,
  ball_in_over integer,
  delivery_type text NOT NULL CHECK (delivery_type IN ('legal','wide','no_ball','bye','leg_bye')),
  runs_off_bat integer NOT NULL DEFAULT 0,
  extra_runs integer NOT NULL DEFAULT 0,
  extra_type text CHECK (extra_type IN ('wide','no_ball','bye','leg_bye')),
  is_wicket boolean NOT NULL DEFAULT false,
  wicket_type text,
  batter text NOT NULL,
  bowler text NOT NULL,
  commentary text,
  scoreboard jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (match_id, seq)
);

CREATE TABLE public.predictions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id text NOT NULL REFERENCES public.matches(id) ON DELETE CASCADE,
  innings_no integer NOT NULL,
  over_no integer NOT NULL,
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  bucket text NOT NULL CHECK (bucket IN ('0-5','6-10','11+')),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','scored')),
  points integer,
  actual_runs integer,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (match_id, innings_no, over_no, user_id)
);

CREATE TABLE public.chat_messages (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  match_id text NOT NULL REFERENCES public.matches(id) ON DELETE CASCADE,
  user_id uuid REFERENCES public.users(id) ON DELETE SET NULL,
  author_name text NOT NULL,
  message text NOT NULL CHECK (char_length(message) BETWEEN 1 AND 500),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.commentary (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  match_id text NOT NULL REFERENCES public.matches(id) ON DELETE CASCADE,
  ball_seq bigint,
  kind text NOT NULL DEFAULT 'ball' CHECK (kind IN ('ball','answer')),
  question text,
  answer text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.match_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  match_id text NOT NULL REFERENCES public.matches(id) ON DELETE CASCADE,
  innings_no integer NOT NULL,
  ball_seq bigint,
  event_type text NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_balls_match_innings_over ON public.balls (match_id, innings_no, over_no);
CREATE INDEX idx_balls_match_created ON public.balls (match_id, created_at);
CREATE INDEX idx_innings_match ON public.innings (match_id);
CREATE INDEX idx_predictions_match_over ON public.predictions (match_id, innings_no, over_no);
CREATE INDEX idx_predictions_user ON public.predictions (user_id);
CREATE INDEX idx_chat_match_recent ON public.chat_messages (match_id, created_at DESC);
CREATE INDEX idx_commentary_match_recent ON public.commentary (match_id, created_at DESC);
CREATE INDEX idx_match_events_match ON public.match_events (match_id, id DESC);

ALTER TABLE public.matches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.innings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.balls ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.predictions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.commentary ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.match_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_config ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "public_read_matches" ON public.matches;
CREATE POLICY "public_read_matches" ON public.matches FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "public_read_innings" ON public.innings;
CREATE POLICY "public_read_innings" ON public.innings FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "public_read_balls" ON public.balls;
CREATE POLICY "public_read_balls" ON public.balls FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "public_read_chat" ON public.chat_messages;
CREATE POLICY "public_read_chat" ON public.chat_messages FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "public_read_commentary" ON public.commentary;
CREATE POLICY "public_read_commentary" ON public.commentary FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "public_read_match_events" ON public.match_events;
CREATE POLICY "public_read_match_events" ON public.match_events FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "users_read_own" ON public.users;
CREATE POLICY "users_read_own" ON public.users FOR SELECT TO authenticated USING (auth.uid() = id);
DROP POLICY IF EXISTS "predictions_read_own" ON public.predictions;
CREATE POLICY "predictions_read_own" ON public.predictions FOR SELECT TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "predictions_insert_own" ON public.predictions;
CREATE POLICY "predictions_insert_own" ON public.predictions FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "chat_insert_authenticated" ON public.chat_messages;
CREATE POLICY "chat_insert_authenticated" ON public.chat_messages FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);

GRANT SELECT ON public.matches, public.innings, public.balls, public.chat_messages, public.commentary, public.match_events TO anon, authenticated;
GRANT SELECT ON public.users TO authenticated;
GRANT SELECT, INSERT ON public.predictions TO authenticated;
GRANT INSERT ON public.chat_messages TO authenticated;

GRANT ALL ON public.users, public.app_config, public.matches, public.innings, public.balls, public.predictions, public.chat_messages, public.commentary, public.match_events TO service_role;
GRANT USAGE ON SEQUENCE public.balls_id_seq, public.chat_messages_id_seq, public.commentary_id_seq, public.match_events_id_seq TO service_role;
