import { useEffect, useState } from 'react';
import { Zap, LogOut, Loader2, WifiOff, Wifi, RefreshCw } from 'lucide-react';
import * as api from '@/lib/api';
import type { Match, Innings, Ball } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useLiveBalls } from '@/lib/useLiveBalls';
import Scoreboard from '@/components/Scoreboard';
import BallFeed from '@/components/BallFeed';
import PredictionCard from '@/components/PredictionCard';
import ChatPanel from '@/components/ChatPanel';
import Leaderboard from '@/components/Leaderboard';
import AskPanel from '@/components/AskPanel';

export default function MatchView({ matchId, onBack }: { matchId: string; onBack: () => void }) {
  const { user, logOut } = useAuth();
  const [match, setMatch] = useState<Match | null>(null);
  const [innings, setInnings] = useState<Innings[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const { balls, connected } = useLiveBalls(matchId, 0);

  async function loadMatch() {
    try {
      const data = await api.getMatch(matchId);
      setMatch(data.match);
      setInnings(data.innings);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load match');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadMatch();
    const timer = setInterval(loadMatch, 10000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [matchId]);

  // Refresh innings totals whenever new balls arrive (scoreboard comes from ball snapshots too).
  useEffect(() => {
    if (balls.length > 0) loadMatch();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [balls.length]);

  if (loading) {
    return (
      <div className="min-h-screen bg-stadium flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-accent" />
      </div>
    );
  }

  if (error || !match) {
    return (
      <div className="min-h-screen bg-stadium flex flex-col items-center justify-center gap-4 p-6 text-center">
        <p className="text-slate-300">{error ?? 'Match not found'}</p>
        <button onClick={onBack} className="btn-primary">
          Back to matches
        </button>
      </div>
    );
  }

  const current = innings.find((i) => i.status === 'live') ?? innings[innings.length - 1];
  const ballsThisOver = current ? current.legal_balls % 6 : 0;
  const currentOver = current ? Math.floor(current.legal_balls / 6) : 0;

  return (
    <div className="min-h-screen bg-stadium">
      <header className="sticky top-0 z-20 border-b border-white/10 bg-ink/85 backdrop-blur">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <button onClick={onBack} className="flex items-center gap-2.5 group min-w-0">
            <span className="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-accent shrink-0">
              <Zap className="w-5 h-5 text-ink" />
            </span>
            <span className="font-display font-bold text-white text-lg group-hover:text-accent transition-colors hidden sm:block">
              Krikbuzz <span className="text-accent">Live</span>
            </span>
          </button>
          <div className="flex items-center gap-3 sm:gap-4">
            <span
              className={`hidden sm:flex items-center gap-1.5 text-xs font-medium ${connected ? 'text-success' : 'text-warning'}`}
              title={connected ? 'Live feed connected' : 'Reconnecting…'}
            >
              {connected ? <Wifi className="w-4 h-4" /> : <WifiOff className="w-4 h-4" />}
              {connected ? 'Live' : 'Reconnecting'}
            </span>
            {user?.role === 'admin' && (
              <span className="text-xs rounded-full bg-accent/15 border border-accent/30 text-accent px-2.5 py-1 font-semibold">
                Admin
              </span>
            )}
            <span className="text-sm text-slate-300 truncate max-w-28 sm:max-w-40">{user?.display_name}</span>
            <button
              onClick={logOut}
              className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors"
              title="Sign out"
            >
              <LogOut className="w-4.5 h-4.5" />
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-8">
        <div className="grid lg:grid-cols-5 gap-6">
          <div className="lg:col-span-3 space-y-6">
            <Scoreboard match={match} innings={innings} balls={balls} connected={connected} />
            <PredictionCard
              match={match}
              currentInnings={current}
              ballsThisOver={ballsThisOver}
              currentOver={currentOver}
            />
            <section>
              <h2 className="font-display font-semibold text-white mb-3 flex items-center gap-2">
                <RefreshCw className="w-4 h-4 text-accent" /> Ball by ball
              </h2>
              <BallFeed balls={balls} />
            </section>
          </div>

          <div className="lg:col-span-2 space-y-6">
            <Leaderboard matchId={matchId} />
            <ChatPanel matchId={matchId} />
            <AskPanel matchId={matchId} />
          </div>
        </div>
      </main>
    </div>
  );
}

export type { Ball };
