import { useEffect, useState } from 'react';
import { Globe, Loader2, RefreshCw, ChevronRight, Radio } from 'lucide-react';
import * as api from '@/lib/api';
import type { RealMatch } from '@/lib/api';

function scoreLine(m: RealMatch): string {
  const ls = m.live_scores;
  if (!ls?.payload) return '';
  const p = ls.payload;
  if (p.runs == null) return '';
  return `${p.runs}${p.wickets != null ? `/${p.wickets}` : ''}${p.overs ? ` (${p.overs} ov)` : ''}`;
}

function timeLine(m: RealMatch): string {
  if (!m.starts_at) return '';
  const d = new Date(m.starts_at);
  const today = new Date();
  const isToday = d.toDateString() === today.toDateString();
  const time = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  return isToday ? `Today ${time}` : d.toLocaleDateString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export default function RealMatches({ onOpen }: { onOpen: (id: string) => void }) {
  const [matches, setMatches] = useState<RealMatch[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function load(showSpinner: boolean) {
    if (showSpinner) setRefreshing(true);
    try {
      const data = await api.getRealMatches();
      setMatches(data);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load live matches');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }

  useEffect(() => {
    load(false);
    const timer = setInterval(() => load(true), 60_000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const live = matches.filter((m) => m.status === 'live');
  const upcoming = matches.filter((m) => m.status !== 'live');

  return (
    <section className="mt-10">
      <div className="flex items-center justify-between mb-4">
        <h2 className="font-display font-semibold text-white text-lg flex items-center gap-2">
          <Globe className="w-5 h-5 text-accent" /> Real matches today
        </h2>
        <button
          onClick={() => load(true)}
          disabled={refreshing}
          className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors"
          title="Refresh"
        >
          <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {loading ? (
        <div className="flex justify-center py-10">
          <Loader2 className="w-6 h-6 animate-spin text-accent" />
        </div>
      ) : error ? (
        <p className="text-sm text-danger">{error}</p>
      ) : matches.length === 0 ? (
        <p className="text-sm text-slate-500 bg-surface/60 border border-white/10 rounded-2xl p-5">
          No national or international matches on the calendar right now — check back later.
        </p>
      ) : (
        <div className="space-y-6">
          {live.length > 0 && (
            <div className="space-y-3">
              {live.map((m) => (
                <RealMatchCard key={m.id} m={m} onOpen={onOpen} live />
              ))}
            </div>
          )}
          {upcoming.length > 0 && (
            <div className="space-y-3">
              <div className="text-xs uppercase tracking-wide text-slate-500">Upcoming & recent</div>
              {upcoming.map((m) => (
                <RealMatchCard key={m.id} m={m} onOpen={onOpen} live={false} />
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}

function RealMatchCard({
  m,
  onOpen,
  live,
}: {
  m: RealMatch;
  onOpen: (id: string) => void;
  live: boolean;
}) {
  const score = scoreLine(m);
  const status = m.live_scores?.payload?.status ?? '';
  return (
    <button
      onClick={() => onOpen(m.id)}
      className="w-full text-left rounded-2xl bg-surface/80 backdrop-blur border border-white/10 p-5 hover:border-accent/40 hover:bg-surface transition-all group"
    >
      <div className="flex items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5 mb-1.5">
            {live ? (
              <span className="flex items-center gap-1.5 text-xs font-bold text-accent">
                <Radio className="w-3.5 h-3.5 animate-pulse" /> LIVE
              </span>
            ) : (
              <span className="text-xs font-semibold text-slate-500">{timeLine(m) || 'Scheduled'}</span>
            )}
            <span className="text-[11px] text-slate-500 truncate">
              {m.live_scores?.payload?.series ?? ''}
            </span>
          </div>
          <div className="font-semibold text-white truncate">
            {m.team_a} vs {m.team_b}
            {m.live_scores?.payload?.description ? (
              <span className="text-slate-400 font-normal"> · {m.live_scores.payload.description}</span>
            ) : null}
          </div>
          <div className="text-sm mt-1">
            {score ? (
              <span className="text-accent font-semibold tabular-nums">{score}</span>
            ) : null}{' '}
            <span className="text-slate-400">{status}</span>
          </div>
        </div>
        <ChevronRight className="w-5 h-5 text-slate-500 group-hover:text-accent shrink-0 transition-colors" />
      </div>
    </button>
  );
}
