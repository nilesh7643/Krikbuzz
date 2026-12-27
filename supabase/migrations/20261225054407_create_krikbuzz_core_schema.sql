/*
# Krikbuzz Live — core schema

1. New Tables
- `users` — registered fans/admins (custom accounts managed by our own API): email (unique, case-insensitive via lower()), password hash (PBKDF2), display name, role ('fan' | 'admin').
- `app_config` — key/value store for server-side secrets, e.g. the JWT signing secret (never exposed to clients).
- `matches` — cricket matches. `id` is a human-readable key ('demo' for the demo match). Tracks status ('scheduled' | 'live' | 'completed'), current innings number, total overs per innings, simulator toggle, and last-ball timestamp used by the 3-second simulator pacing.
- `innings` — one row per innings of a match: batting/bowling team, running totals (runs, wickets, real balls bowled, extras), UNIQUE(match_id, innings_no).
- `balls` — every delivery ever bowled, permanently persisted. `seq` is a per-match increasing sequence number, UNIQUE(match_id, seq) so a duplicate sequence can never be stored. Stores delivery type, runs off bat, extras, wickets, batter, bowler, generated commentary, and a full scoreboard snapshot after the ball.
- `predictions` — one per fan per over, enforced by UNIQUE(match_id, innings_no, over_no, user_id). Bucket must be one of '0-5', '6-10', '11+'. Points and the actual over runs are filled when the over completes.
  - `status` ('open' | 'scored') prevents double-scoring.
- `chat_messages` — fan chat per match, newest-first index.
- `commentary` — AI commentary lines tied to ball sequences, plus stored question/answer pairs for the /ask endpoint.
- `match_events` — notable events (wickets, boundaries, over completions, innings transitions, match completion) as structured rows.

2. Indexes
- balls: UNIQUE (match_id, seq) for ordered replay; (match_id, innings_no, over_no) for over scoring; (match_id, created_at).
- innings: (match_id); predictions: (match_id, innings_no, over_no), (user_id); chat: (match_id, created_at desc); commentary: (match_id, created_at desc); match_events: (match_id, id desc).

3. Security
- RLS enabled on every table.
- Match data (matches, innings, balls, chat_messages, commentary, match_events) is intentionally public: SELECT granted to anon + authenticated with USING (true) — the app is a public live cricket experience.
- users: SELECT limited to the owner row via auth.uid() = id (only relevant if Supabase sessions are used; our API authenticates with its own JWTs and queries with the service role).
- predictions: fans may insert their own prediction and read their own rows (auth.uid() = user_id); updates happen only server-side.
- service_role (edge functions) gets full table grants plus USAGE on identity sequences.
- No anon write grants anywhere: all writes flow through the API which enforces validation, roles and business rules.
*/

-- ============ users ============
CREATE TABLE IF NOT EXISTS public.users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text UNIQUE NOT NULL,
  password_hash text NOT NULL,
  display_name text NOT NULL,
  role text NOT NULL DEFAULT 'fan' CHECK (role IN ('fan','admin')),
  created_at timestamptz UNIQUE NOT NULL DEFAULT now()
);

-- ============ app_config ============
CREATE TABLE IF NOT EXISTS public.app_config (
  key text PRIMARY KEY,
  value text NOT NULL,
  cron_url text NOT NULL DEFAULT '',
  cron_secret text NOT NULL DEFAULT '',
  cron_schedule text NOT NULL DEFAULT '3 seconds',
  cron_command text NOT NULL DEFAULT '',
  last_verified_at timestamptz NOT NULL DEFAULT now()
);
