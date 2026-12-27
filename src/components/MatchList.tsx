import { useEffect, useState } from 'react';
import { Zap, Loader2, Radio, Trophy, MessageCircle, Sparkles, ChevronRight } from 'lucide-react';
import * as api from '@/lib/api';
import type { Match } from '@/lib/api';

export default function MatchList({ onOpen }: { onOpen: (id: string) => void }) {
  const [matches, setMatches] = useState<Match[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const data = await api.getMatches();
        if (!cancelled) {
          setMatches(data);
          setError(null);
        }
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Could not load matches');
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    const timer = setInterval(load, 10000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, []);

  return (
    <div className="min-h-screen bg-stadium">
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-10 sm:py-14">
        <div className="text-center mb-10">
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-accent shadow-glow mb-4">
            <Zap className="w-8 h-8 text-ink" />
          </div>
          <h1 className="font-display text-4xl font-bold text-white tracking-tight">
            Krikbuzz <span className="text-accent">Live</span>
          </h1>
          <p className="text-slate-400 mt-2">Real-time cricket, ball by ball. Pick a match.</p>
        </div>

        {loading ? (
          <div className="flex justify-center py-16">
            <Loader2 className="w-7 h-7 animate-spin text-accent" />
          </div>
        ) : error ? (
          <p className="text-center text-danger">{error}</p>
        ) : matches.length === 0 ? (
          <p className="text-center text-slate-400">No matches yet.</p>
        ) : (
          <div className="space-y-3">
            {matches.map((m) => (
              <button
                key={m.id}
                onClick={() => onOpen(m.id)}
                className="w-full text-left rounded-2xl bg-surface/80 backdrop-blur border border-white/10 p-5 hover:border-accent/40 hover:bg-surface transition-all group"
              >
                <div className="flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2.5 mb-1.5">
                      {m.status === 'live' ? (
                        <span className="flex items-center gap-1.5 text-xs font-bold text-accent">
                          <Radio className="w-3.5 h-3.5 animate-pulse" /> LIVE
                        </span>
                      ) : m.status === 'completed' ? (
                        <span className="text-xs font-semibold text-slate-500">FINISHED</span>
                      ) : (
                        <span className="text-xs font-semibold text-slate-500">SOON</span>
                      )}
                    </div>
                    <div className="font-semibold text-white truncate">{m.name}</div>
                    <div className="text-sm text-slate-400 truncate">
                      {m.team_a} vs {m.team_b} · {m.total_overs} overs
                    </div>
                  </div>
                  <ChevronRight className="w-5 h-5 text-slate-500 group-hover:text-accent shrink-0 transition-colors" />
                </div>
                <div className="flex items-center gap-4 mt-3 pt-3 border-t border-white/5 text-[11px] text-slate-500">
                  <span className="flex items-center gap-1">
                    <Trophy className="w-3.5 h-3.5" /> Predictions
                  </span>
                  <span className="flex items-center gap-1">
                    <MessageCircle className="w-3.5 h-3.5" /> Chat
                  </span>
                  <span className="flex items-center gap-1">
                    <Sparkles className="w-3.5 h-3.5" /> Ask AI
                  </span>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
