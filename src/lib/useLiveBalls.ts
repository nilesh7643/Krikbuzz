import { useCallback, useEffect, useRef, useState } from 'react';
import * as api from '@/lib/api';
import type { Ball } from '@/lib/api';

// Subscribes to the live ball stream for a match: replays everything after `since`,
// then tails the stream. Deduplicates by sequence and keeps balls ascending.
export function useLiveBalls(matchId: string, since = 0) {
  const [balls, setBalls] = useState<Ball[]>([]);
  const [connected, setConnected] = useState(false);
  const lastSeq = useRef(since);

  const push = useCallback((incoming: Ball[]) => {
    if (incoming.length === 0) return;
    setBalls((prev) => {
      const seen = new Set(prev.map((b) => b.seq));
      const fresh = incoming.filter((b) => !seen.has(b.seq));
      if (fresh.length === 0) return prev;
      return [...prev, ...fresh].sort((a, b) => a.seq - b.seq);
    });
    lastSeq.current = Math.max(lastSeq.current, ...incoming.map((b) => b.seq));
  }, []);

  useEffect(() => {
    let cancelled = false;
    let closeStream: (() => void) | null = null;

    async function start() {
      // Replay from storage first (ascending, deduped), then go live.
      try {
        const { balls: replayed } = await api.getBalls(matchId, since);
        if (cancelled) return;
        push(replayed);
      } catch {
        // fall through to the stream, which also replays
      }

      if (cancelled) return;
      setConnected(true);
      closeStream = api.openLiveFeed(
        matchId,
        lastSeq.current,
        (ball) => push([ball]),
        () => setConnected(false)
      );
    }

    start();
    return () => {
      cancelled = true;
      closeStream?.();
    };
  }, [matchId, since, push]);

  return { balls, connected };
}
