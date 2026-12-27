/*
# Seed the demo match

1. Data
- Inserts the 'demo' match (Krikbuzz Live Demo T20, Rajasthan Royals vs Kolkata Knight Riders, 20 overs) if it does not exist.
- The match row is what the simulator, API and live hub key off; innings 1 is opened by the admin simulator-start endpoint (or automatically on first tick).

2. Notes
- Idempotent: uses ON CONFLICT DO NOTHING and never overwrites an existing match row.
- Does NOT enable the simulator cron job by itself — starting it is an explicit admin action so the demo can be controlled.
*/

INSERT INTO public.matches (id, name, team_a, team_b, total_overs, status, current_innings_no, simulator_enabled)
VALUES ('demo', 'Krikbuzz Live Demo T20', 'Rajasthan Royals', 'Kolkata Knight Riders', 20, 'live', 0, false)
ON CONFLICT (id) DO NOTHING;
