import { useEffect, useState } from 'react';
import { Trophy, Loader2 } from 'lucide-react';
import * as api from '@/lib/api';
import type { LeaderboardRow } from '@/lib/api';
import { SectionCard } from './PredictionCard';

export default function Leaderboard({ matchId }: { matchId: string }) {
  const [rows, setRows] = useState<LeaderboardRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const data = await api.getLeaderboard(matchId);
        if (!cancelled) {
          setRows(data);
          setError(null);
        }
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Failed to load');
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
  }, [matchId]);

  const medal = (i: number) => (i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : `${i + 1}.`);

  return (
    <SectionCard icon={<Trophy className="w-4 h-4 text-accent" />} title="Leaderboard">
      {loading ? (
        <div className="flex justify-center py-6">
          <Loader2 className="w-5 h-5 animate-spin text-slate-500" />
        </div>
      ) : error ? (
        <p className="text-sm text-danger">{error}</p>
      ) : rows.length === 0 ? (
        <p className="text-sm text-slate-500 py-4 text-center">
          No predictions yet — be the first to call an over!
        </p>
      ) : (
        <div className="space-y-1.5">
          {rows.map((r, i) => (
            <div
              key={r.user_id}
              className={`flex items-center gap-3 rounded-lg px-3 py-2.5 ${
                i === 0 ? 'bg-accent/10 border border-accent/30' : 'bg-ink/40'
              }`}
            >
              <span className="w-7 text-center text-sm shrink-0">{medal(i)}</span>
              <div className="min-w-0 flex-1">
                <div className="text-sm font-medium text-white truncate">{r.display_name}</div>
                <div className="text-[11px] text-slate-500">
                  {r.correct_overs} perfect over{r.correct_overs === 1 ? '' : 's'} · {r.overs_predicted} predicted
                </div>
              </div>
              <span className="font-display font-bold text-accent tabular-nums">{r.total_points}</span>
            </div>
          ))}
        </div>
      )}
    </SectionCard>
  );
}
