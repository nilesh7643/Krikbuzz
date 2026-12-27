# Project memory

## Product intent & audience

- **Krikbuzz Live**: real-time cricket app combining live scoreboard, ball-by-ball feed, predictions, chat, leaderboard, and an AI-style Q&A (`/ask`) grounded in real match data. Now full-stack with real external match data.
- Two data sources: real matches synced from Cricbuzz's public feed (national + international, live/upcoming with real scores and schedules) and an internal demo match run by a simulator.
- Audience: cricket fans following live matches; first created account is admin and runs the simulation.

## Brand personality & voice

- Live, energetic sports-product feel; assistant-style answers in `/ask` grounded in real match data, no invented stats.

## Visual design & UX direction

- "Night stadium" theme: pitch-green accents on midnight-navy dark background; Sora (display) / Inter (body).
- Screens: dark sign-in/sign-up welcome, match list (real live/upcoming matches + demo match tagged LIVE), live scoreboard, ball-by-ball feed, predictions, leaderboard, fan chat, `/ask` with preset question buttons.
- Scoreboard: big score, overs, run rate, extras, chase target in 2nd innings, latest commentary line, over ball pips (green = 4s, accent = 6s, red = wicket).
- Live-connection indicator; SSE-driven updates for scoreboard/feed/leaderboard; chat auto-refresh. Responsive phone → desktop.
- Stack: Vite + React + Tailwind + lucide-react; `@/` alias per `.bolt/prompt`. Frontend Supabase config injected via dev-server environment in Vite config (no `.env` file).

## Decisions, constraints & rationale

- **Real-data sync**: a DB-scheduled job refreshes real matches/scores ~once a minute from Cricbuzz public feed; lives in the database so it survives restarts. Protected against overlapping runs; sync takes ~15s/run (reads each match page once, capped work after an earlier 25s+ timeout caused by double-fetching pages).
- **Demo simulator**: DB-scheduled tick every second, bowls a ball ~every 3s for match `demo`; stateless, resumes mid-match across restarts. Demo matches end — if scoreboard is empty, a fresh demo match may need to be started.
- **Database**: 9 tables (users, matches, innings, balls, predictions, chat, commentary, match events, sequence counter); unique per-match ball sequence prevents duplicate deliveries; each ball stores a full scoreboard snapshot.
- **Cricket engine**: transactional scoring (runs, wickets, wides, no-balls, byes, leg-byes, over completion, innings transitions, run rate, chase targets); wides/no-balls don't consume legal balls; server-only functions.
- **Auth**: PBKDF2-hashed passwords, JWT tokens, fan/admin roles; first account is admin; admin-only simulate endpoints. Never store tokens/passwords in code or memory.
- **Real-time**: serverless runtime doesn't support WebSocket → SSE (`/ws?matchId=demo&since=N`) with ordered replay of missed balls, heartbeats, cleanup.
- **Predictions**: 10 pts correct runs bucket (0–5 / 6–10 / 11+), 3 pts near miss; lock at over start.
- Overs are 0-indexed by convention.
- A 7-test suite against the live engine previously caught no-ball extras, over-numbering off-by-one, and prediction-close bugs.
- Sign-in "useAuth" errors seen in preview were stale-page artifacts — hard refresh fixes; build is correct.

## Open questions & assumptions

- "Use next 6 month limits" — unresolved; unclear what limits apply (date ranges, prediction windows, rate limits, plan/expiry) and where.
- Prediction-close timing may need product confirmation.
- Manual QA in a running preview is pending beyond the latest verified end-to-end check.
- Admin tooling beyond simulator/sync endpoints may be needed.
- Cricbuzz public feed dependency: format/reliability could change; sync duration (~15s) acceptable for 1-minute cadence but may need tuning.