import { useState } from 'react';
import { Target, Loader2, CheckCircle2, AlertCircle } from 'lucide-react';
import * as api from '@/lib/api';
import { useAuth } from '@/lib/auth';
import type { Innings, Match } from '@/lib/api';

const BUCKETS = [
  { key: '0-5', label: '0–5 runs', hint: 'Tight over' },
  { key: '6-10', label: '6–10 runs', hint: 'Steady over' },
  { key: '11+', label: '11+ runs', hint: 'Boundary fest' },
] as const;

interface Props {
  match: Match;
  currentInnings: Innings | undefined;
  ballsThisOver: number;
  currentOver: number;
}

export default function PredictionCard({ match, currentInnings, ballsThisOver, currentOver }: Props) {
  const { user } = useAuth();
  const [selected, setSelected] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const overClosed = ballsThisOver > 0; // a ball has been bowled in this over -> closed
  const canPredict = !!user && match.status === 'live' && currentInnings && !overClosed && !done;

  async function submit() {
    if (!selected || !currentInnings) return;
    setBusy(true);
    setError(null);
    try {
      await api.submitPrediction(match.id, {
        innings: currentInnings.innings_no,
        over: currentOver,
        bucket: selected as '0-5' | '6-10' | '11+',
      });
      setDone(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save prediction');
    } finally {
      setBusy(false);
    }
  }

  if (!user) {
    return (
      <SectionCard icon={<Target className="w-4 h-4 text-accent" />} title="Predict the over">
        <p className="text-sm text-slate-400">
          Sign in to predict how many runs the next over will produce. Correct bucket earns 10
          points, close guess earns 3.
        </p>
      </SectionCard>
    );
  }

  return (
    <SectionCard icon={<Target className="w-4 h-4 text-accent" />} title={`Predict over ${currentOver + 1}`}>
      {done ? (
        <div className="flex items-center gap-2 text-sm text-success">
          <CheckCircle2 className="w-4 h-4" /> Prediction locked in — points land when the over ends.
        </div>
      ) : overClosed ? (
        <p className="text-sm text-slate-400">
          Predictions are closed for this over. Get ready for over {currentOver + 2}!
        </p>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-2.5">
            {BUCKETS.map((b) => (
              <button
                key={b.key}
                type="button"
                disabled={!canPredict || busy}
                onClick={() => setSelected(b.key)}
                className={`rounded-xl border px-3 py-3.5 text-center transition-all disabled:opacity-40 ${
                  selected === b.key
                    ? 'border-accent bg-accent/10 shadow-glow'
                    : 'border-white/10 bg-ink/40 hover:border-white/25'
                }`}
              >
                <div className={`font-display font-bold text-lg ${selected === b.key ? 'text-accent' : 'text-white'}`}>
                  {b.label}
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">{b.hint}</div>
              </button>
            ))}
          </div>

          {error && (
            <div className="flex items-center gap-2 mt-3 text-sm text-danger">
              <AlertCircle className="w-4 h-4" /> {error}
            </div>
          )}

          <button
            type="button"
            disabled={!canPredict || busy || !selected}
            onClick={submit}
            className="btn-primary w-full mt-4"
          >
            {busy ? <Loader2 className="w-5 h-5 animate-spin" /> : `Lock in over ${currentOver + 1}`}
          </button>
          <p className="text-[11px] text-slate-500 mt-2 text-center">
            One prediction per over · closes when the over starts
          </p>
        </>
      )}
    </SectionCard>
  );
}

export function SectionCard({
  icon,
  title,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="bg-surface/80 backdrop-blur rounded-2xl border border-white/10 p-5">
      <div className="flex items-center gap-2 mb-3">
        {icon}
        <h3 className="font-semibold text-white">{title}</h3>
      </div>
      {children}
    </div>
  );
}
