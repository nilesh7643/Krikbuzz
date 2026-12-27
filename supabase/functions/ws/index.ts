// Krikbuzz Live — real-time hub edge function
// GET /ws?matchId=demo&since=0  → Server-Sent Events stream of balls.
//
// Why SSE: Supabase edge functions do not support the WebSocket upgrade handshake
// (no raw TCP socket access in the Deno runtime). SSE is the standard HTTP-native
// substitute: one persistent connection, server-push within the 1s budget, automatic
// browser reconnection, and works through every proxy. Clients that can only use
// WebSockets can consume the same feed through any SSE-to-WS shim, but the browser
// EventSource API is the intended consumer.
//
// Behavior:
//   - Verifies match exists.
//   - Replays every ball with seq > since from persistent storage, ascending.
//   - Then polls persistent storage at 500ms and pushes new balls (well within 1s).
//   - Heartbeat comment every 15s keeps the connection alive through proxies.
//   - Full cleanup on abort: polling stops, no leaked timers.

import { serviceClient, corsHeaders } from '../_shared/db.ts';

const POLL_MS = 500;
const HEARTBEAT_MS = 15_000;

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 200, headers: corsHeaders });
  }
  if (req.method !== 'GET') {
    return new Response(JSON.stringify({ error: 'method not allowed' }), {
      status: 405,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  const url = new URL(req.url);
  const matchId = url.searchParams.get('matchId') ?? url.searchParams.get('match_id') ?? '';
  const sinceRaw = url.searchParams.get('since') ?? '0';
  const since = Number(sinceRaw);

  if (!matchId) {
    return new Response(JSON.stringify({ error: 'matchId query parameter is required' }), {
      status: 422,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
  if (!Number.isFinite(since) || since < 0) {
    return new Response(JSON.stringify({ error: 'since must be a non-negative integer' }), {
      status: 422,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  const admin = serviceClient();
  const { data: match } = await admin.from('matches').select('id').eq('id', matchId).maybeSingle();
  if (!match) {
    return new Response(JSON.stringify({ error: 'match not found' }), {
      status: 404,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  const encoder = new TextEncoder();
  let lastSeq = Math.floor(since);
  let closed = false;

  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: string, data: unknown) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
        } catch {
          closed = true;
        }
      };

      const close = () => {
        if (closed) return;
        closed = true;
        try {
          controller.close();
        } catch {
          /* already closed */
        }
      };
      req.signal.addEventListener('abort', close);

      send('open', { matchId, since, at: new Date().toISOString() });

      // 1) Replay missed balls from persistent storage, ascending.
      let replayed = 0;
      while (!closed) {
        const { data: batch, error } = await admin
          .from('balls')
          .select('*')
          .eq('match_id', matchId)
          .gt('seq', lastSeq)
          .order('seq', { ascending: true })
          .limit(500);
        if (error) {
          send('error', { message: error.message });
          break;
        }
        if (!batch || batch.length === 0) break;
        for (const ball of batch) {
          send('ball', ball);
          lastSeq = Math.max(lastSeq, Number(ball.seq));
          replayed++;
        }
        if (batch.length < 500) break;
      }

      // 2) Live tail: poll persistent storage — every fan gets the same durable feed.
      let ticks = 0;
      while (!closed) {
        await new Promise((r) => setTimeout(r, POLL_MS));
        if (closed) break;
        try {
          const { data: fresh, error } = await admin
            .from('balls')
            .select('*')
            .eq('match_id', matchId)
            .gt('seq', lastSeq)
            .order('seq', { ascending: true })
            .limit(100);
          if (error) {
            send('error', { message: error.message });
            continue;
          }
          for (const ball of fresh ?? []) {
            send('ball', ball);
            lastSeq = Math.max(lastSeq, Number(ball.seq));
          }
          ticks++;
          if (ticks % (HEARTBEAT_MS / POLL_MS) === 0) {
            if (!closed) {
              try {
                controller.enqueue(encoder.encode(`: heartbeat ${new Date().toISOString()}\n\n`));
              } catch {
                close();
              }
            }
          }
        } catch {
          // transient failure — keep the stream alive and retry next tick
        }
      }
      close();
    },
    cancel() {
      closed = true;
    },
  });

  return new Response(stream, {
    headers: {
      ...corsHeaders,
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  });
});
