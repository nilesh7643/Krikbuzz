// Krikbuzz Live — REST API edge function
// Routes (prefixed /api):
//   GET  /api/health
//   GET  /api/matches
//   GET  /api/matches/:id
//   GET  /api/matches/:id/balls?since=:seq
//   POST /api/matches/:id/predictions   { innings, over, bucket }   (auth)
//   GET  /api/matches/:id/leaderboard
//   POST /api/matches/:id/chat          { text }                     (auth)
//   POST /api/matches/:id/ask           { question }
//   POST /api/matches/:id/simulate                                    (admin)
//   POST /api/matches/:id/simulator     { enabled }                  (admin)

import { serviceClient, json, err, readJson, authenticate, corsHeaders } from '../_shared/db.ts';
import { JwtPayload } from '../_shared/crypto.ts';

const VALID_BUCKETS = ['0-5', '6-10', '11+'];

function routeAfter(pathname: string): { parts: string[] } {
  const clean = pathname.replace(/\/+$/, '');
  const idx = clean.indexOf('/api/');
  const sub = idx >= 0 ? clean.slice(idx + 5) : clean.replace(/.*\/api\//, '');
  return { parts: sub.split('/').filter(Boolean) };
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  try {
    const { parts } = routeAfter(new URL(req.url).pathname);
    const admin = serviceClient();

    // ---------- GET /api/health ----------
    if (parts[0] === 'health' && req.method === 'GET') {
      return json({ status: 'ok' });
    }

    // ---------- GET /api/matches ----------
    if (parts[0] === 'matches' && parts.length === 1 && req.method === 'GET') {
      const { data, error } = await admin
        .from('matches')
        .select('*')
        .order('created_at', { ascending: true });
      if (error) throw error;
      return json({ matches: data });
    }

    // ---------- GET /api/live — real matches + cached scores ----------
    if (parts[0] === 'live' && parts.length === 1 && req.method === 'GET') {
      // Refresh from the source when cache is older than 60s (best-effort, non-blocking errors).
      const { data: freshest } = await admin
        .from('live_scores')
        .select('external_updated_at')
        .order('external_updated_at', { ascending: false })
        .limit(1);
      const lastSync = freshest?.[0]?.external_updated_at
        ? new Date(freshest[0].external_updated_at as string).getTime()
        : 0;
      let syncedNow = false;
      if (Date.now() - lastSync > 60_000) {
        try {
          const syncRes = await fetch(
            `${Deno.env.get('SUPABASE_URL')}/functions/v1/matches-sync`,
            { method: 'POST', headers: { Authorization: `Bearer ${Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')}` } }
          );
          syncedNow = syncRes.ok;
        } catch {
          /* serve cache on sync failure */
        }
      }

      const { data: matches, error } = await admin
        .from('matches')
        .select('*, live_scores(payload, commentary, external_updated_at)')
        .eq('source', 'cricbuzz')
        .order('starts_at', { ascending: true, nullsFirst: false });
      if (error) throw error;
      return json({ matches: matches ?? [], syncedNow });
    }

    // ---------- /api/matches/:id/... ----------
    if (parts[0] === 'matches' && parts.length >= 2) {
      const matchId = decodeURIComponent(parts[1]);
      const sub = parts[2] ?? '';

      const { data: match, error: mErr } = await admin
        .from('matches')
        .select('*')
        .eq('id', matchId)
        .maybeSingle();
      if (mErr) throw mErr;
      if (!match) return err('match not found', 404);

      // GET /api/matches/:id
      if (sub === '' && req.method === 'GET') {
        const { data: innings } = await admin
          .from('innings')
          .select('*')
          .eq('match_id', matchId)
          .order('innings_no');
        return json({ match, innings: innings ?? [] });
      }

      // GET /api/matches/:id/balls?since=:seq
      if (sub === 'balls' && req.method === 'GET') {
        const sinceRaw = new URL(req.url).searchParams.get('since') ?? '-1';
        const since = Number(sinceRaw);
        if (!Number.isFinite(since) || !Number.isInteger(since) || since < -1) {
          return err('since must be an integer sequence number (>= -1)', 422);
        }
        const { data, error } = await admin
          .from('balls')
          .select('*')
          .eq('match_id', matchId)
          .gt('seq', since)
          .order('seq', { ascending: true })
          .limit(1000);
        if (error) throw error;
        return json({ balls: data ?? [] });
      }

      // POST /api/matches/:id/predictions
      if (sub === 'predictions' && req.method === 'POST') {
        const user: JwtPayload | null = await authenticate(req);
        if (!user) return err('authentication required', 401);

        const body = await readJson(req);
        const inningsNo = Number(body.innings);
        const overNo = Number(body.over);
        const bucket = String(body.bucket ?? '');

        if (!Number.isInteger(inningsNo) || inningsNo < 1 || inningsNo > 2)
          return err('innings must be 1 or 2', 422);
        if (!Number.isInteger(overNo) || overNo < 0 || overNo > (match.total_overs as number) - 1)
          return err(`over must be between 0 and ${(match.total_overs as number) - 1}`, 422);
        if (!VALID_BUCKETS.includes(bucket))
          return err('bucket must be one of 0-5, 6-10, 11+', 422);

        // Prediction must be for the current innings and a future over (closes when the over starts).
        const currentInnings = match.current_innings_no as number;
        if (inningsNo !== currentInnings)
          return err('predictions are only accepted for the current innings', 422);
        const oversDone = Math.floor(
          await (async () => {
            const { data: inn } = await admin
              .from('innings')
              .select('legal_balls')
              .eq('match_id', matchId)
              .eq('innings_no', currentInnings)
              .maybeSingle();
            return inn ? (inn.legal_balls as number) / 6 : 0;
          })()
        );
        if (overNo < oversDone) return err('this over has already started or finished', 422);
        if (overNo === oversDone && (await oversStarted(matchId, currentInnings, oversDone, admin)))
          return err('this over has already started', 422);

        const { error: insErr } = await admin.from('predictions').insert({
          match_id: matchId,
          innings_no: inningsNo,
          over_no: overNo,
          user_id: user.sub,
          bucket,
        });
        if (insErr) {
          if (insErr.code === '23505')
            return err('you have already predicted for this over', 409);
          throw insErr;
        }
        return json({ ok: true, message: 'prediction saved' }, 201);
      }

      // GET /api/matches/:id/leaderboard
      if (sub === 'leaderboard' && req.method === 'GET') {
        const { data, error } = await admin.rpc('krikbuzz_leaderboard', { p_match_id: matchId });
        if (error) throw error;
        return json({ leaderboard: data ?? [] });
      }

      // POST /api/matches/:id/chat
      if (sub === 'chat' && req.method === 'POST') {
        const user = await authenticate(req);
        if (!user) return err('authentication required', 401);

        const body = await readJson(req);
        const text = String(body.text ?? '').trim();
        if (text.length < 1 || text.length > 500) return err('text must be 1-500 characters', 422);

        const { data: profile } = await admin
          .from('users')
          .select('display_name')
          .eq('id', user.sub)
          .maybeSingle();

        const { data: msg, error } = await admin
          .from('chat_messages')
          .insert({
            match_id: matchId,
            user_id: user.sub,
            author_name: profile?.display_name ?? user.email,
            message: text,
          })
          .select('*')
          .single();
        if (error) throw error;
        return json({ message: msg }, 201);
      }

      // POST /api/matches/:id/ask
      if (sub === 'ask' && req.method === 'POST') {
        const body = await readJson(req);
        const question = String(body.question ?? '').trim();
        if (question.length < 3 || question.length > 300)
          return err('question must be 3-300 characters', 422);

        const answer = await answerQuestion(admin, matchId, question);

        await admin.from('commentary').insert({
          match_id: matchId,
          kind: 'answer',
          question,
          answer,
        });
        return json({ answer });
      }

      // POST /api/matches/:id/simulate (admin only)
      if (sub === 'simulate' && req.method === 'POST') {
        const user = await authenticate(req);
        if (!user) return err('authentication required', 401);
        if (user.role !== 'admin') return err('admin role required', 403);

        const { data: sb, error } = await admin.rpc('krikbuzz_sim_tick', { p_match_id: matchId });
        if (error) throw error;
        return json({ simulated: sb });
      }

      // POST /api/matches/:id/simulator { enabled } (admin only) — start/stop + schedule
      if (sub === 'simulator' && req.method === 'POST') {
        const user = await authenticate(req);
        if (!user) return err('authentication required', 401);
        if (user.role !== 'admin') return err('admin role required', 403);

        const body = await readJson(req);
        const enabled = Boolean(body.enabled);

        const { error: upErr } = await admin
          .from('matches')
          .update({ simulator_enabled: enabled, status: enabled ? 'live' : match.status })
          .eq('id', matchId);
        if (upErr) throw upErr;

        if (enabled) {
          // make sure innings 1 exists
          const { data: inn } = await admin
            .from('innings')
            .select('id')
            .eq('match_id', matchId)
            .eq('innings_no', 1)
            .maybeSingle();
          if (!inn) {
            const { error: openErr } = await admin.rpc('krikbuzz_open_innings', {
              p_match_id: matchId,
              p_innings_no: 1,
              p_batting_team: match.team_a,
              p_bowling_team: match.team_b,
            });
            if (openErr) throw openErr;
            await admin.from('matches').update({ current_innings_no: 1 }).eq('id', matchId);
          }
          const { data: job, error: jobErr } = await admin.rpc('krikbuzz_schedule_sim', {
            p_match_id: matchId,
          });
          if (jobErr) throw jobErr;
          return json({ ok: true, simulator: 'started', job });
        }

        const { data: job, error: jobErr } = await admin.rpc('krikbuzz_unschedule_sim', {
          p_match_id: matchId,
        });
        if (jobErr) throw jobErr;
        return json({ ok: true, simulator: 'stopped', job });
      }
    }

    return err('not found', 404);
  } catch (e) {
    return err(e instanceof Error ? e.message : 'internal error', 500);
  }
});

async function oversStarted(
  matchId: string,
  inningsNo: number,
  overNo: number,
  admin: ReturnType<typeof serviceClient>
): Promise<boolean> {
  const { data } = await admin
    .from('balls')
    .select('seq')
    .eq('match_id', matchId)
    .eq('innings_no', inningsNo)
    .eq('over_no', overNo)
    .limit(1);
  return (data?.length ?? 0) > 0;
}

// Rule-based AI commentary answer over the match's real data.
async function answerQuestion(
  admin: ReturnType<typeof serviceClient>,
  matchId: string,
  question: string
): Promise<string> {
  const q = question.toLowerCase();

  const { data: innings } = await admin
    .from('innings')
    .select('*')
    .eq('match_id', matchId)
    .order('innings_no');
  const current = innings?.find((i) => i.status === 'live') ?? innings?.[innings.length - 1];
  if (!current) return 'The match has not started yet — no innings data available.';

  const bat = current.batting_team as string;
  const score = `${current.runs}/${current.wickets} in ${Math.floor(
    (current.legal_balls as number) / 6
  )}.${(current.legal_balls as number) % 6} overs`;

  if (q.includes('score') || q.includes('total') || q.includes('how many runs')) {
    return `${bat} are ${score}, with ${current.extras} extras.`;
  }

  if (q.includes('run rate') || q.includes('rr')) {
    const rr =
      current.legal_balls > 0
        ? ((current.runs as number) / (current.legal_balls as number) * 6).toFixed(2)
        : '0.00';
    return `${bat} are scoring at ${rr} runs per over (${score}).`;
  }

  if (q.includes('top scorer') || q.includes('highest') || q.includes('most runs')) {
    const { data: top } = await admin
      .from('balls')
      .select('batter, runs_off_bat')
      .eq('match_id', matchId)
      .eq('innings_no', current.innings_no);
    if (!top) return 'No deliveries bowled yet this innings.';
    const agg = new Map<string, number>();
    for (const b of top as { batter: string; runs_off_bat: number }[]) {
      agg.set(b.batter, (agg.get(b.batter) ?? 0) + b.runs_off_bat);
    }
    let best: [string, number] | null = null;
    for (const [b, r] of agg) if (!best || r > best[1]) best = [b, r];
    return best && best[1] > 0
      ? `The top scorer is ${best[0]} with ${best[1]} runs.`
      : 'No batter has scored yet — all runs so far are extras or dots.';
  }

  if (q.includes('wicket') || q.includes('out') || q.includes('fall')) {
    const { count } = await admin
      .from('balls')
      .select('seq', { count: 'exact', head: true })
      .eq('match_id', matchId)
      .eq('innings_no', current.innings_no)
      .eq('is_wicket', true);
    return `${current.wickets} wicket${current.wickets === 1 ? '' : 's'} have fallen. ${bat} are ${score}.`;
  }

  if (q.includes('bowler') || q.includes('bowling')) {
    const { data: recent } = await admin
      .from('balls')
      .select('bowler')
      .eq('match_id', matchId)
      .eq('innings_no', current.innings_no)
      .order('seq', { ascending: false })
      .limit(1);
    return recent?.length
      ? `Most recently, ${recent[0].bowler} was bowling. ${bat} are ${score}.`
      : 'No deliveries bowled yet.';
  }

  if (q.includes('predict') || q.includes('who will win')) {
    return `It is too close to call! ${bat} are ${score}. Keep predicting to earn points.`;
  }

  return `${bat} are currently ${score} with ${current.extras} extras. Ask me about the score, run rate, top scorer, wickets or the current bowler!`;
}
