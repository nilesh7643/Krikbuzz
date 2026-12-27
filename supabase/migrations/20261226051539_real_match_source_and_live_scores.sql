/*
# Real match data: source tracking + live score cache

1. Modified tables
- `matches`: new columns
  - `source` ('engine' | 'cricbuzz', default 'engine') — engine matches are simulated here; 'cricbuzz' rows mirror real-world matches.
  - `starts_at` (timestamptz, nullable) — real scheduled start time when known.
  Existing engine rows are untouched.

2. New tables
- `live_scores` — cached real-time snapshot per real match: `payload` (score, overs, run rate, striker/bowler), `commentary` (latest lines), `external_updated_at`. Refreshed by the matches-sync function.

3. Security
- RLS enabled on live_scores with public read (intentionally public live data), no public writes — sync uses service role.
- service_role gets full grants on live_scores.
- New matches columns carry no policy change (public read already granted on matches).
*/

ALTER TABLE public.matches ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'engine';
ALTER TABLE public.matches ADD COLUMN IF NOT EXISTS starts_at timestamptz;

CREATE TABLE IF NOT EXISTS public.live_scores (
  match_id text PRIMARY KEY REFERENCES public.matches(id) ON DELETE CASCADE,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  commentary jsonb NOT NULL DEFAULT '[]'::jsonb,
  external_updated_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.live_scores ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "public_read_live_scores" ON public.live_scores;
CREATE POLICY "public_read_live_scores" ON public.live_scores FOR SELECT TO anon, authenticated USING (true);

GRANT SELECT ON public.live_scores TO anon, authenticated;
GRANT ALL ON public.live_scores TO service_role;
