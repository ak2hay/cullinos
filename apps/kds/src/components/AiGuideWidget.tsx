import { useEffect, useId, useRef, useState } from 'react';
import { apiRequest } from '@/lib/api';

type Turn = { role: 'user' | 'assistant'; content: string };

export function AiGuideWidget() {
  const titleId = useId();
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [conversationId, setConversationId] = useState<string>();
  const [turns, setTurns] = useState<Turn[]>([]);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [turns, open]);

  async function send(message: string) {
    const text = message.trim();
    if (!text || busy) return;
    setBusy(true);
    setTurns((t) => [...t, { role: 'user', content: text }]);
    setInput('');
    try {
      const res = await apiRequest<{ conversationId: string; reply: string }>('/ai/chat', {
        method: 'POST',
        body: JSON.stringify({
          message: text,
          conversationId,
          channel: 'kds',
          route: '/',
          module: 'kitchen',
        }),
      });
      setConversationId(res.conversationId);
      setTurns((t) => [...t, { role: 'assistant', content: res.reply }]);
    } catch {
      setTurns((t) => [
        ...t,
        { role: 'assistant', content: 'AI Guide is temporarily unavailable.' },
      ]);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={open ? titleId : undefined}
        onClick={() => setOpen((v) => !v)}
        className="fixed bottom-4 right-4 z-40 h-11 rounded-full bg-zinc-900 px-4 text-sm font-semibold text-emerald-300 shadow-lg"
      >
        AI Guide
      </button>
      {open ? (
        <div
          role="dialog"
          aria-labelledby={titleId}
          className="fixed bottom-20 right-4 z-40 flex h-[380px] w-[320px] flex-col overflow-hidden rounded-xl border border-zinc-700 bg-zinc-950 text-zinc-100 shadow-2xl"
        >
          <header className="flex items-center justify-between border-b border-zinc-800 px-3 py-2">
            <h2 id={titleId} className="text-sm font-semibold">
              Cullinos AI Guide
            </h2>
            <button type="button" className="text-xs text-zinc-400" onClick={() => setOpen(false)}>
              Close
            </button>
          </header>
          <div ref={listRef} className="min-h-0 flex-1 space-y-2 overflow-y-auto p-3 text-sm">
            {turns.length === 0 ? (
              <p className="text-zinc-400">Ask how to use the kitchen display or ticket statuses.</p>
            ) : null}
            {turns.map((t, i) => (
              <div
                key={i}
                className={
                  t.role === 'user'
                    ? 'ml-6 rounded-lg bg-zinc-800 px-2 py-1.5'
                    : 'mr-4 rounded-lg bg-emerald-950/40 px-2 py-1.5'
                }
              >
                {t.content}
              </div>
            ))}
          </div>
          <form
            className="flex gap-2 border-t border-zinc-800 p-2"
            onSubmit={(e) => {
              e.preventDefault();
              void send(input);
            }}
          >
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              disabled={busy}
              className="min-w-0 flex-1 rounded border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-sm"
              placeholder="Ask…"
            />
            <button
              type="submit"
              disabled={busy || !input.trim()}
              className="rounded bg-emerald-500 px-3 py-1.5 text-sm font-medium text-zinc-900 disabled:opacity-50"
            >
              Send
            </button>
          </form>
        </div>
      ) : null}
    </>
  );
}
