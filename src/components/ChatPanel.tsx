import { useEffect, useRef, useState } from 'react';
import { MessageCircle, Loader2, Send } from 'lucide-react';
import * as api from '@/lib/api';
import { useAuth } from '@/lib/auth';
import type { ChatMessage } from '@/lib/api';
import { SectionCard } from './PredictionCard';

export default function ChatPanel({ matchId }: { matchId: string }) {
  const { user } = useAuth();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const msgs = await api.getChat(matchId);
        if (!cancelled) setMessages(msgs);
      } catch {
        /* chat is non-critical */
      }
    }
    load();
    const timer = setInterval(load, 5000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [matchId]);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [messages.length]);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed || !user) return;
    setBusy(true);
    setError(null);
    try {
      const msg = await api.sendChat(matchId, trimmed);
      setMessages((prev) => [...prev, msg]);
      setText('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Message failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <SectionCard icon={<MessageCircle className="w-4 h-4 text-accent" />} title="Fan chat">
      <div ref={listRef} className="h-64 overflow-y-auto space-y-2.5 pr-1 -mr-1 mb-3 chat-scroll">
        {messages.length === 0 ? (
          <p className="text-sm text-slate-500 py-6 text-center">
            No messages yet — start the conversation!
          </p>
        ) : (
          messages.map((m) => (
            <div key={m.id} className="text-sm">
              <span className="font-semibold text-accent">{m.author_name}</span>{' '}
              <span className="text-slate-200 break-words">{m.message}</span>
            </div>
          ))
        )}
      </div>

      {user ? (
        <form onSubmit={send} className="flex gap-2">
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={500}
            placeholder="Great shot!"
            className="input-field flex-1"
          />
          <button type="submit" disabled={busy || !text.trim()} className="btn-primary !px-3.5">
            {busy ? <Loader2 className="w-5 h-5 animate-spin" /> : <Send className="w-5 h-5" />}
          </button>
        </form>
      ) : (
        <p className="text-xs text-slate-500">Sign in to join the chat.</p>
      )}

      {error && <p className="text-xs text-danger mt-2">{error}</p>}
    </SectionCard>
  );
}
