// Krikbuzz Live — automated backend test suite (edge function)
// Run: POST /tests (or GET with ?run=1). Executes against the LIVE database and
// reports pass/fail for every backend requirement. Cleans up all test data at the end.

import { serviceClient, json, err, corsHeaders } from '../_shared/db.ts';
import { hashPassword, verifyPassword, signJwt, verifyJwt, resolveJwtSecret } from '../_shared/crypto.ts';

interface TestResult {
  name: string;
  pass: boolean;
  detail?: string;
}

async function runTests(): Promise<TestResult[]> {
  const results: TestResult[] = [];
  const t = async (name: string, fn: () => Promise<void>) => {
    try {
      await fn();
      results.push({ name, pass: true });
    } catch (e) {
      results.push({ name, pass: false, detail: e instanceof Error ? e.message : String(e) });
    }
  };
  const assert = (cond: unknown, msg: string): void => {
    if (!cond) throw new Error(msg);
  };

  const admin = serviceClient();
  const suffix = Date.now().toString(36);
  const testMatchId = `test_${suffix}`;
  const testEmail = `fan_${suffix}@krikbuzz.test`;
  const adminEmail = `admin_${suffix}@krikbuzz.test`;
  const testPassword = 'Str0ngPass!23';

  // ============ 1. crypto: password hashing ============
  await t('password hash roundtrip', async () => {
    const h = await hashPassword(testPassword);
    assert(h.startsWith('pbkdf2$'), 'hash format');
    assert(await verifyPassword(testPassword, h), 'correct password verifies');
    assert(!(await verifyPassword('wrong', h)), 'wrong password rejected');
  });

  // ============ 2. crypto: JWT ============
  await t('jwt sign/verify roundtrip', async () => {
    const secret = await resolveJwtSecret();
    const now = Math.floor(Date.now() / 1000);
    const token = await signJwt({ sub: 'u1', email: 'a@b.c', role: 'fan', iat: now, exp: now + 60 }, secret);
    const payload = await verifyJwt(token, secret);
    assert(payload?.sub === 'u1', 'payload roundtrip');
    assert(payload?.role === 'fan', 'role claim');
    const expired = await signJwt({ sub: 'u1', email: 'a@b.c', role: 'fan', iat: now - 120, exp: now - 60 }, secret);
    assert((await verifyJwt(expired, secret)) === null, 'expired token rejected');
    assert((await verifyJwt(token + 'x', secret)) === null, 'tampered token rejected');
  });

  // ============ 3. match + innings setup for engine tests ============
  await t('create test match (4 overs) + innings', async () => {
    const { error } = await admin.from('matches').insert({
      id: testMatchId, name: 'Engine Test', team_a: 'Team A', team_b: 'Team B',
      total_overs: 4, status: 'live', current_innings_no: 1, simulator_enabled: false,
    });
    assert(!error, `insert match: ${error?.message}`);
    const { error: e2 } = await admin.rpc('krikbuzz_open_innings', {
      p_match_id: testMatchId, p_innings_no: 1, p_batting_team: 'Team A', p_bowling_team: 'Team B',
    });
    assert(!e2, `open innings: ${e2?.message}`);
    const { error: e3 } = await admin.from('matches').update({ current_innings_no: 1 }).eq('id', testMatchId);
    assert(!e3, `set current innings: ${e3?.message}`);
  });

  // ============ 4. scoring: legal balls ============
  await t('score legal balls: 0,1,2,3,4,6', async () => {
    for (const runs of [0, 1, 2, 3, 4, 6]) {
      const { data, error } = await admin.rpc('krikbuzz_score_ball', {
        p_match_id: testMatchId, p_delivery_type: 'legal', p_runs_off_bat: runs, p_extra_runs: 0,
        p_is_wicket: false, p_wicket_type: null, p_batter: 'T1', p_bowler: 'B1',
      });
      assert(!error, `score ${runs}: ${error?.message}`);
      const sb = data as { runs: number; legal_balls: number };
      assert(sb.legal_balls === runs + 1, `legal ball count after ${runs}th ball`);
    }
    const { data: inn } = await admin.from('innings').select('runs, legal_balls')
      .eq('match_id', testMatchId).eq('innings_no', 1).single();
    assert((inn as { runs: number }).runs === 16, `total runs = 16, got ${(inn as { runs: number }).runs}`);
    assert((inn as { legal_balls: number }).legal_balls === 6, 'over complete at 6 legal balls');
  });

  // ============ 5. scoring: wides and no-balls are NOT legal balls ============
  await t('wide + no_ball do not consume a legal ball', async () => {
    const before = await admin.from('innings').select('legal_balls, runs, extras')
      .eq('match_id', testMatchId).eq('innings_no', 1).single();
    const b = before.data as { legal_balls: number; runs: number; extras: number };

    const { error: wErr } = await admin.rpc('krikbuzz_score_ball', {
      p_match_id: testMatchId, p_delivery_type: 'wide', p_runs_off_bat: 0, p_extra_runs: 1,
      p_is_wicket: false, p_wicket_type: null, p_batter: 'T1', p_bowler: 'B1',
    });
    assert(!wErr, `wide: ${wErr?.message}`);

    const { error: nErr } = await admin.rpc('krikbuzz_score_ball', {
      p_match_id: testMatchId, p_delivery_type: 'no_ball', p_runs_off_bat: 2, p_extra_runs: 1,
      p_is_wicket: false, p_wicket_type: null, p_batter: 'T1', p_bowler: 'B1',
    });
    assert(!nErr, `no_ball: ${nErr?.message}`);

    const after = await admin.from('innings').select('legal_balls, runs, extras')
      .eq('match_id', testMatchId).eq('innings_no', 1).single();
    const a = after.data as { legal_balls: number; runs: number; extras: number };
    assert(a.legal_balls === b.legal_balls, 'legal balls unchanged for wide/no_ball');
    assert(a.runs === b.runs + 4, `runs +4 (1 wide + 1 nb penalty + 2 bat), got ${a.runs - b.runs}`);
    assert(a.extras === b.extras + 2, 'extras +2 (wide + nb penalty)');
  });

  // ============ 6. scoring: byes and leg-byes ============
  await t('byes/leg_byes count as legal balls with extras', async () => {
    const before = await admin.from('innings').select('legal_balls, runs, extras')
      .eq('match_id', testMatchId).eq('innings_no', 1).single();
    const b = before.data as { legal_balls: number; runs: number; extras: number };

    const { error } = await admin.rpc('krikbuzz_score_ball', {
      p_match_id: testMatchId, p_delivery_type: 'bye', p_runs_off_bat: 0, p_extra_runs: 2,
      p_is_wicket: false, p_wicket_type: null, p_batter: 'T1', p_bowler: 'B1',
    });
    assert(!error, `bye: ${error?.message}`);

    const after = await admin.from('innings').select('legal_balls, runs, extras')
      .eq('match_id', testMatchId).eq('innings_no', 1).single();
    const a = after.data as { legal_balls: number; runs: number; extras: number };
    assert(a.legal_balls === b.legal_balls + 1, 'bye consumes a legal ball');
    assert(a.runs === b.runs + 2, 'bye adds 2 runs');
    assert(a.extras === b.extras + 2, 'bye runs are extras');
  });

  // ============ 7. validation rejects bad input ============
  await t('engine rejects invalid deliveries', async () => {
    const cases: [string, () => Promise<unknown>][] = [
      ['bad type', () => admin.rpc('krikbuzz_score_ball', {
        p_match_id: testMatchId, p_delivery_type: 'bogus', p_runs_off_bat: 0, p_extra_runs: 0,
        p_is_wicket: false, p_wicket_type: null, p_batter: 'X', p_bowler: 'Y' })],
      ['wide without run', () => admin.rpc('krikbuzz_score_ball', {
        p_match_id: testMatchId, p_delivery_type: 'wide', p_runs_off_bat: 0, p_extra_runs: 0,
        p_is_wicket: false, p_wicket_type: null, p_batter: 'X', p_bowler: 'Y' })],
      ['negative runs', () => admin.rpc('krikbuzz_score_ball', {
        p_match_id: testMatchId, p_delivery_type: 'legal', p_runs_off_bat: -1, p_extra_runs: 0,
        p_is_wicket: false, p_wicket_type: null, p_batter: 'X', p_bowler: 'Y' })],
    ];
    for (const [name, call] of cases) {
      const { error } = await call() as { error: { message: string } | null };
      assert(error, `expected rejection: ${name}`);
    }
  });

  // ============ 8. wickets + innings transition ============
  await t('wickets end innings at 10 and open innings 2', async () => {
    // Fill remaining 5 balls of over 1, then bowl wickets until 10 fall (max 4 overs).
    // Current: 7 legal balls. Over 1 needs 5 more. Then 17 more legal balls are available;
    // we need up to 9 wickets: bowl legal balls with wicket=true until innings closes.
    for (let i = 0; i < 40; i++) {
      const { data: m } = await admin.from('matches').select('current_innings_no').eq('id', testMatchId).single();
      if ((m as { current_innings_no: number }).current_innings_no === 2) break;
      const { data: inn } = await admin.from('innings').select('wickets, status')
        .eq('match_id', testMatchId).eq('innings_no', 1).single();
      if ((inn as { status: string }).status !== 'live') break;
      await admin.rpc('krikbuzz_score_ball', {
        p_match_id: testMatchId, p_delivery_type: 'legal', p_runs_off_bat: 0, p_extra_runs: 0,
        p_is_wicket: true, p_wicket_type: 'bowled', p_batter: 'T2', p_bowler: 'B2',
      });
    }
    const { data: m2 } = await admin.from('matches').select('current_innings_no').eq('id', testMatchId).single();
    assert((m2 as { current_innings_no: number }).current_innings_no === 2, 'innings 2 opened');
    const { data: i1 } = await admin.from('innings').select('wickets, status')
      .eq('match_id', testMatchId).eq('innings_no', 1).single();
    assert((i1 as { wickets: number }).wickets === 10, `10 wickets, got ${(i1 as { wickets: number }).wickets}`);
    assert((i1 as { status: string }).status === 'completed', 'innings 1 completed');
    const { data: i2 } = await admin.from('innings').select('batting_team')
      .eq('match_id', testMatchId).eq('innings_no', 2).single();
    assert((i2 as { batting_team: string }).batting_team === 'Team B', 'teams swapped in innings 2');
  });

  // ============ 9. users + prediction scoring ============
  await t('users created + prediction awarded 10/3/0 points', async () => {
    const { data: u1, error: e1 } = await admin.from('users')
      .insert({ email: testEmail, password_hash: await hashPassword(testPassword), display_name: 'Fan One', role: 'fan' })
      .select('id').single();
    assert(!e1, `create user1: ${e1?.message}`);
    const { data: u2, error: e2 } = await admin.from('users')
      .insert({ email: adminEmail, password_hash: await hashPassword(testPassword), display_name: 'Fan Two', role: 'fan' })
      .select('id').single();
    assert(!e2, `create user2: ${e2?.message}`);

    // Innings 2 is at over 0 with 0 balls. Predict over 0 for both users.
    const { error: p1 } = await admin.from('predictions').insert({
      match_id: testMatchId, innings_no: 2, over_no: 0, user_id: (u1 as { id: string }).id, bucket: '6-10',
    });
    assert(!p1, `insert prediction 1: ${p1?.message}`);
    const { error: p2 } = await admin.from('predictions').insert({
      match_id: testMatchId, innings_no: 2, over_no: 0, user_id: (u2 as { id: string }).id, bucket: '0-5',
    });
    assert(!p2, `insert prediction 2: ${p2?.message}`);

    // Duplicate must fail.
    const { error: dup } = await admin.from('predictions').insert({
      match_id: testMatchId, innings_no: 2, over_no: 0, user_id: (u1 as { id: string }).id, bucket: '11+',
    });
    assert(dup, 'duplicate prediction rejected');

    // Bowl exactly 6 legal balls totalling 7 runs -> '6-10' correct (10), '0-5' adjacent (3).
    const plan = [0, 1, 0, 6, 0, 0]; // 7 runs
    for (const runs of plan) {
      const { error } = await admin.rpc('krikbuzz_score_ball', {
        p_match_id: testMatchId, p_delivery_type: 'legal', p_runs_off_bat: runs, p_extra_runs: 0,
        p_is_wicket: false, p_wicket_type: null, p_batter: 'T3', p_bowler: 'B3',
      });
      assert(!error, `bowl ${runs}: ${error?.message}`);
    }

    const { data: preds } = await admin.from('predictions')
      .select('user_id, bucket, points, actual_runs, status')
      .eq('match_id', testMatchId).eq('innings_no', 2).eq('over_no', 0);
    assert((preds ?? []).length === 2, 'both predictions scored');
    const p1r = (preds ?? []).find((p) => p.bucket === '6-10');
    const p2r = (preds ?? []).find((p) => p.bucket === '0-5');
    assert(p1r?.points === 10, `correct bucket = 10 pts, got ${p1r?.points}`);
    assert(p2r?.points === 3, `adjacent bucket = 3 pts, got ${p2r?.points}`);
    assert(p1r?.actual_runs === 7 && p2r?.actual_runs === 7, 'actual runs recorded = 7');
  });

  // ============ 10. leaderboard ============
  await t('leaderboard ranks correctly', async () => {
    const { data, error } = await admin.rpc('krikbuzz_leaderboard', { p_match_id: testMatchId });
    assert(!error, `leaderboard: ${error?.message}`);
    const rows = data as { display_name: string; total_points: number; correct_overs: number }[];
    assert(rows.length === 2, 'two fans on leaderboard');
    assert(rows[0].display_name === 'Fan One', 'Fan One ranked first');
    assert(rows[0].total_points === 10 && rows[0].correct_overs === 1, 'winner totals');
    assert(rows[1].total_points === 3, 'runner-up totals');
  });

  // ============ 11. cleanup ============
  await t('cleanup test data', async () => {
    const { error } = await admin.from('matches').delete().eq('id', testMatchId);
    assert(!error, `delete match: ${error?.message}`);
    await admin.from('users').delete().eq('email', testEmail);
    await admin.from('users').delete().eq('email', adminEmail);
  });

  return results;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 200, headers: corsHeaders });
  }
  if (req.method !== 'POST' && req.method !== 'GET') return err('method not allowed', 405);

  try {
    const results = await runTests();
    const passed = results.filter((r) => r.pass).length;
    return json({
      summary: `${passed}/${results.length} passed`,
      pass: passed === results.length,
      results,
    });
  } catch (e) {
    return err(e instanceof Error ? e.message : 'test runner crashed', 500);
  }
});
