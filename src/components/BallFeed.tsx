import { useMemo } from 'react';
import { MessageSquare } from 'lucide-react';
import type { Ball } from '@/lib/api';

interface Props {
  balls: Ball[];
}

function label(ball: Ball): string {
  if (ball.is_wicket) return 'W';
  if (ball.delivery_type === 'wide') return 'wd';
  if (ball.delivery_type === 'no_ball') return 'nb';
  if (ball.delivery_type === 'bye') return `${ball.extra_runs}b`;
  if (ball.delivery_type === 'leg_bye') return `${ball.extra_runs}lb`;
  return String(ball.runs_off_bat);
}

function pipClass(ball: Ball): string {
  const base = 'w-9 h-9 rounded-full flex items-center justify-center text-sm font-bold shrink-0';
  if (ball.is_wicket) return `${base} bg-danger text-white`;
  if (ball.delivery_type === 'wide' || ball.delivery_type === 'no_ball')
    return `${base} bg-warning/20 text-warning border border-warning/40`;
  if (ball.runs_off_bat === 6) return `${base} bg-accent text-ink`;
  if (ball.runs_off_bat === 4) return `${base} bg-success text-ink`;
  if (ball.runs_off_bat > 0) return `${base} bg-white/10 text-white`;
  return `${base} bg-white/5 text-slate-400`;
}

export default function BallFeed({ balls }: Props) {
  const reversed = useMemo(() => [...balls].reverse(), [balls]);

  if (balls.length === 0) {
    return (
      <div className="text-center py-10 text-slate-500 text-sm">
        Waiting for the first ball…
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {reversed.map((ball) => (
        <div
          key={ball.seq}
          className="flex items-start gap-3 rounded-xl bg-surface/60 border border-white/5 px-4 py-3 hover:border-white/15 transition-colors"
        >
          <span className={pipClass(ball)}>{label(ball)}</span>
          <div className="min-w-0 flex-1">
            <div className="text-xs text-slate-500 mb-0.5">
              Over {ball.over_no + 1} · ball {ball.ball_in_over ?? '—'} · {ball.batter} v {ball.bowler}
            </div>
            <p className="text-sm text-slate-200 leading-relaxed">{ball.commentary}</p>
          </div>
        </div>
      ))}
      {balls.length === 0 && (
        <div className="flex items-center justify-center gap-2 text-slate-500 text-sm py-6">
          <MessageSquare className="w-4 h-4" /> Commentary appears here ball by ball
        </div>
      )}
    </div>
  );
}
