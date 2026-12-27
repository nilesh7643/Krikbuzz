import { useEffect, useState } from 'react';
import { Activity, Radio } from 'lucide-react';
import * as api from '@/lib/api';
import type { Innings, Match } from '@/lib/api';
import type { Ball } from '@/lib/api';

interface Props {
  match: Match;
  innings: Innings[];
  balls: Ball[];
  connected: boolean;
}

function BallPip({ ball }: { ball: Ball }) {
  const base =
    'w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold shrink-0 transition-all';
  if (ball.is_wicket) return <span className={`${base} bg-danger text-white`}>W</span>;
  if (ball.delivery_type === 'wide')
    return <span className={`${base} bg-warning/20 text-warning border border-warning/40`}>wd</span>;
  if (ball.delivery_type === 'no_ball')
    return <span className={`${base} bg-warning/20 text-warning border border-warning/40`}>nb</span>;
  if (ball.runs_off_bat === 6) return <span className={`${base} bg-accent text-ink`}>6</span>;
  if (ball.runs_off_bat === 4) return <span className={`${base} bg-success text-ink`}>4</span>;
  if (ball.runs_off_bat > 0) return <span className={`${base} bg-white/10 text-white`}>{ball.runs_off_bat}</span>;
  return <span className={`${base} bg-white/5 text-slate-400`}>·</span>;
}

export default function Scoreboard({ match, innings, balls, connected }: Props) {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setTick((v) => v + 1), 1000);
    return () => clearInterval(t);
  }, []);

  const current = innings.find((i) => i.status === 'live') ?? innings[innings.length - 1];
  const latest = balls[balls.length - 1];
  const thisOver = balls.filter(
    (b) => current && b.innings_no === current.innings_no && b.over_no === Math.floor((current.legal_balls - 1) / 6)
  );

  void tick; // rerender every second for the live clock feel

  const overs = current
    ? `${Math.floor(current.legal_balls / 6)}.${current.legal_balls % 6}`
    : '0.0';
  const rr = current && current.legal_balls > 0
    ? ((current.runs / current.legal_balls) * 6).toFixed(2)
    : '0.00';

  return (
    <div className="bg-surface/80 backdrop-blur rounded-2xl border border-white/10 overflow-hidden">
      <div className="flex items-center justify-between px-5 py-3 border-b border-white/10 bg-ink/40">
        <div className="flex items-center gap-2 min-w-0">
          {match.status === 'live' && connected ? (
            <span className="flex items-center gap-1.5 text-xs font-semibold text-accent">
              <Radio className="w-4 h-4 animate-pulse" /> LIVE
            </span>
          ) : match.status === 'completed' ? (
            <span className="text-xs font-semibold text-slate-400">FULL TIME</span>
          ) : (
            <span className="text-xs font-semibold text-slate-400">PRE-MATCH</span>
          )}
          <span className="text-sm text-slate-300 truncate">{match.name}</span>
        </div>
        <span className="text-xs text-slate-400 shrink-0 ml-3">
          {match.total_overs} overs · T20
        </span>
      </div>

      <div className="p-5 sm:p-6">
        {current ? (
          <div className="flex flex-wrap items-end gap-x-8 gap-y-4">
            <div>
              <div className="text-sm text-slate-400 mb-1">{current.batting_team}</div>
              <div className="font-display text-5xl font-bold text-white tabular-nums leading-none">
                {current.runs}
                <span className="text-slate-400">/</span>
                {current.wickets}
              </div>
            </div>
            <div className="grid grid-cols-3 gap-4 sm:gap-6 pb-1">
              <Stat label="Overs" value={overs} />
              <Stat label="Run rate" value={rr} />
              <Stat label="Extras" value={String(current.extras)} />
            </div>
          </div>
        ) : (
          <div className="text-slate-400">Play about to begin…</div>
        )}

        {innings.length > 1 && (
          <div className="mt-4 pt-4 border-t border-white/10 text-sm text-slate-400">
            {innings[0].batting_team} made {innings[0].runs}/{innings[0].wickets}
            {current && current.innings_no === 2 && (
              <span className="text-accent ml-2">
                Target {innings[0].runs + 1}
              </span>
            )}
          </div>
        )}

        {latest?.commentary && (
          <div className="mt-5 flex items-start gap-2.5 rounded-xl bg-ink/50 border border-white/5 px-4 py-3">
            <Activity className="w-4 h-4 text-accent mt-0.5 shrink-0" />
            <p className="text-sm text-slate-200 leading-relaxed">{latest.commentary}</p>
          </div>
        )}

        {thisOver.length > 0 && (
          <div className="mt-4 flex items-center gap-1.5 flex-wrap">
            <span className="text-xs text-slate-500 mr-1">This over</span>
            {thisOver.map((b) => (
              <BallPip key={b.seq} ball={b} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-[11px] uppercase tracking-wide text-slate-500">{label}</div>
      <div className="text-lg font-semibold text-white tabular-nums">{value}</div>
    </div>
  );
}
