import { useState } from 'react';
import { Sparkles, Loader2, Send } from 'lucide-react';
import * as api from '@/lib/api';
import { SectionCard } from './PredictionCard';

const SUGGESTIONS = [
  'What is the current run rate?',
  'Who is the top scorer?',
  'How many wickets have fallen?',
  'Who is bowling right now?',
];

export default function AskPanel({ matchId }: { matchId: string }) {
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState<string | null>(null);
  const [history, setHistory] = useState<{ q: string; a: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function ask(q: string) {
    const trimmed = q.trim();
    if (trimmed.length < 3 || busy) return;
    setBusy(true);
    setError(null);
    try {
      const a = await api.askQuestion(matchId, trimmed);
      setAnswer(a);
      setHistory((prev) => [{ q: trimmed, a }, ...prev].slice(0, 5));
      setQuestion('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not answer');
    } finally {
      setBusy(false);
    }
  }

  return (
    <SectionCard icon={<Sparkles className="w-4 h-4 text-accent" />} title="Ask the buzz">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          ask(question);
        }}
        className="flex gap-2"
      >
        <input
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          maxLength={300}
          placeholder="Who is the top scorer?"
          className="input-field flex-1"
        />
        <button type="submit" disabled={busy || question.trim().length < 3} className="btn-primary !px-3.5">
          {busy ? <Loader2 className="w-5 h-5 animate-spin" /> : <Send className="w-5 h-5" />}
        </button>
      </form>

      {answer === null && history.length === 0 && (
        <div className="flex flex-wrap gap-1.5 mt-3">
          {SUGGESTIONS.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => ask(s)}
              className="text-xs rounded-full border border-white/10 bg-ink/40 px-3 py-1.5 text-slate-300 hover:border-accent/50 hover:text-accent transition-colors"
            >
              {s}
            </button>
          ))}
        </div>
      )}

      {error && <p className="text-sm text-danger mt-3">{error}</p>}

      {answer !== null && (
        <div className="mt-3 rounded-xl bg-accent/10 border border-accent/25 px-4 py-3">
          <p className="text-sm text-white leading-relaxed">{answer}</p>
        </div>
      )}

      {history.length > 1 && (
        <div className="mt-4 space-y-2 border-t border-white/10 pt-3">
          {history.slice(1).map((h, i) => (
            <div key={i} className="text-xs">
              <div className="text-slate-500">{h.q}</div>
              <div className="text-slate-300">{h.a}</div>
            </div>
          ))}
        </div>
      )}
    </SectionCard>
  );
}
