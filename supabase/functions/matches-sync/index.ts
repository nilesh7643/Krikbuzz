// Krikbuzz Live — real match sync edge function
// Pulls today's national + international matches from Cricbuzz's public endpoints
// (no API key) and upserts them into our matches table with a live score cache.
//
// GET/POST /sync  → sync live + upcoming + recent matches, returns summary.
// Safe to call repeatedly (idempotent upserts); concurrent calls are guarded by
// a pg advisory lock so duplicate cron/HTTP triggers don't double-write.

import { serviceClient, json, err, corsHeaders } from '../_shared/db.ts';

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36';
const ALLOWED_HOST = 'www.cricbuzz.com';

interface CbTeam {
  id?: number;
  name?: string;
  shortName?: string;
}
interface CbHeader {
  matchId?: number;
  matchDescription?: string;
  matchFormat?: string;
  matchType?: string;
  state?: string;
  status?: string;
  complete?: boolean;
  matchStartTimestamp?: number;
  seriesName?: string;
  team1?: CbTeam;
  team2?: CbTeam;
}
interface CbMini {
  batTeam?: { teamScore?: number; teamWkts?: number };
  overs?: number[] | number;
  currentRunRate?: number | string;
  status?: string;
  target?: number;
  inningsId?: number;
}
interface CbMatchPage {
  matchHeader?: CbHeader;
  miniscore?: CbMini;
  matchCommentary?: Record<string, { headline?: string;commType?: string }>;
}

async function fetchJson(url: string): Promise<unknown> {
  const parsed = new URL(url);
  if (parsed.host !== ALLOWED_HOST) throw new Error('blocked host');
  const res = await fetch(url, {
    headers: { 'User-Agent': UA, Accept: 'application/json' },
  });
  if (!res.ok) throw new Error(`fetch ${res.status}`);
  return res.json();
}

async function fetchPage(url: string): Promise<string> {
  const parsed = new URL(url);
  if (parsed.host !== ALLOWED_HOST) throw new Error('blocked host');
  const res = await fetch(url, { headers: { 'User-Agent': UA } });
  if (!res.ok) throw new Error(`fetch ${res.status}`);
  return res.text();
}

interface RealMatch {
  externalId: string;
  description: string;
  seriesName: string;
  teamA: string;
  teamB: string;
  format: string;
  state: string; // Live | Complete | Preview | Innings Break ...
  status: string;
  startsAt: string | null;
}

function scoreFromPage(page: CbMatchPage): { payload: Record<string, unknown>; commentary: string[] } | null {
  const mini = page.miniscore ?? {};
  const header = page.matchHeader ?? {};
  const oversRaw = mini.overs;
  const overs = Array.isArray(oversRaw) ? oversRaw.join('.') : String(oversRaw ?? '');
  const payload = {
    runs: mini.batTeam?.teamScore ?? null,
    wickets: mini.batTeam?.teamWkts ?? null,
    overs,
    run_rate: mini.currentRunRate != null ? String(mini.currentRunRate) : null,
    target: mini.target ?? null,
    status: mini.status ?? header.status ?? '',
    state: header.state ?? '',
    teams: {
      a: header.team1?.name ?? '',
      b: header.team2?.name ?? '',
      a_short: header.team1?.shortName ?? '',
      b_short: header.team2?.shortName ?? '',
    },
    format: header.matchFormat ?? '',
    description: header.matchDescription ?? '',
    series: header.seriesName ?? '',
  };
  const commentary: string[] = [];
  const comm = page.matchCommentary ?? {};
  for (const [ts, item] of Object.entries(comm)) {
    if (item?.headline) commentary.push(`${ts}:${item.headline}`);
    if (commentary.length >= 12) break;
  }
  return { payload, commentary };
}

// Live + upcoming lists come from the schedule page; each links a match id.
async function listRealMatches(): Promise<{
  live: RealMatch[];
  upcoming: RealMatch[];
  pages: Map<string, CbMatchPage>;
}> {
  const html = await fetchPage('https://www.cricbuzz.com/cricket-match/live-scores');
  const seen = new Map<string, { slug: string; order: number }>();
  const re = /\/live-cricket-scores\/(\d+)\/([a-z0-9-]+)/g;
  let m: RegExpExecArray | null;
  let order = 0;
  while ((m = re.exec(html)) !== null) {
    if (!seen.has(m[1])) seen.set(m[1], { slug: m[2], order: order++ });
  }

  const live: RealMatch[] = [];
  const upcoming: RealMatch[] = [];
  // Resolve details for every listed match of the day (national + international + leagues).
  // Pages are kept so live scores come from the same fetch (no second round-trip).
  const pages = new Map<string, CbMatchPage>();
  const ids = [...seen.entries()].slice(0, 15);

  await Promise.all(
    ids.map(async ([id, { slug }]) => {
      try {
        const page = (await fetchJson(`https://www.cricbuzz.com/api/mcenter/comm/${id}`)) as CbMatchPage;
        const h = page.matchHeader;
        if (!h?.team1?.name || !h?.team2?.name) return;
        pages.set(id, page);
        const rm: RealMatch = {
          externalId: id,
          description: h.matchDescription ?? slug,
          seriesName: h.seriesName ?? '',
          teamA: h.team1.name,
          teamB: h.team2.name,
          format: h.matchFormat ?? '',
          state: h.state ?? '',
          status: h.status ?? '',
          startsAt: h.matchStartTimestamp ? new Date(h.matchStartTimestamp).toISOString() : null,
        };
        if (h.complete) {
          // completed matches: keep at most a couple recent ones
          if (upcoming.length + live.length < 12) upcoming.push(rm);
        } else if (h.state === 'Preview' || h.state === 'Toss') {
          upcoming.push(rm);
        } else {
          live.push(rm);
        }
      } catch {
        /* skip match on per-item failure */
      }
    })
  );

  return { live, upcoming, pages };
}

function slugify(seriesName: string, externalId: string): string {
  const s = seriesName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40);
  return `real-${s || 'match'}-${externalId}`;
}

async function runSync(): Promise<Record<string, unknown>> {
  const admin = serviceClient();
  // Record this project's own URL so the database scheduler can invoke us later.
  const selfUrl = Deno.env.get('SUPABASE_URL');
  if (selfUrl) {
    await admin
      .from('app_config')
      .upsert({ key: 'project_url', value: selfUrl }, { onConflict: 'key' });
  }
  // Advisory lock: concurrent syncs (cron + manual) serialize; second caller no-ops fast.
  const { data: locked } = await admin.rpc('krikbuzz_try_sync_lock');
  if (!locked) return { ok: true, skipped: 'another sync is running' };

  try {
    const { live, upcoming, pages } = await listRealMatches();
    const all = [...live, ...upcoming];
    let upserted = 0;

    for (const rm of all) {
      const id = slugify(rm.seriesName, rm.externalId);
      const status = live.some((l) => l.externalId === rm.externalId) ? 'live' : 'scheduled';
      const { error } = await admin.from('matches').upsert(
        {
          id,
          name: `${rm.description} — ${rm.seriesName}`.slice(0, 120),
          team_a: rm.teamA,
          team_b: rm.teamB,
          total_overs: rm.format.toUpperCase().includes('TEST') ? 90 : 20,
          status,
          source: 'cricbuzz',
          starts_at: rm.startsAt,
          simulator_enabled: false,
        },
        { onConflict: 'id' }
      );
      if (error) throw error;
      upserted++;

      if (status === 'live') {
        const page = pages.get(rm.externalId);
        const score = page ? scoreFromPage(page) : null;
        if (score) {
          await admin.from('live_scores').upsert(
            {
              match_id: id,
              payload: score.payload,
              commentary: score.commentary,
              external_updated_at: new Date().toISOString(),
            },
            { onConflict: 'match_id' }
          );
        }
      }
    }

    // stop mirroring real matches that vanished from the feed (e.g. removed)
    if (all.length > 0) {
      const keep = new Set(all.map((rm) => slugify(rm.seriesName, rm.externalId)));
      const { data: existing } = await admin
        .from('matches')
        .select('id')
        .eq('source', 'cricbuzz');
      const stale = (existing ?? []).map((r) => r.id as string).filter((id) => !keep.has(id));
      for (const id of stale) {
        await admin.from('matches').delete().eq('id', id);
      }
    }

    return {
      ok: true,
      live: live.length,
      upcoming: upcoming.length,
      upserted,
    };
  } finally {
    await admin.rpc('krikbuzz_release_sync_lock');
  }
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 200, headers: corsHeaders });
  }
  if (req.method !== 'GET' && req.method !== 'POST') return err('method not allowed', 405);
  try {
    return json(await runSync());
  } catch (e) {
    return err(e instanceof Error ? e.message : 'sync failed', 500);
  }
});
