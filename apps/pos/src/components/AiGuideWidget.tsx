import { useEffect, useId, useRef, useState } from 'react';
import { apiRequest } from '@/lib/api';

type Turn = { role: 'user' | 'assistant'; content: string };
type Pending = {
  actionId: string;
  summary: string;
  before?: unknown;
  after?: unknown;
};

export function AiGuideWidget() {
  const titleId = useId();
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [conversationId, setConversationId] = useState<string>();
  const [turns, setTurns] = useState<Turn[]>([]);
  const [pending, setPending] = useState<Pending | null>(null);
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
      const res = await apiRequest<{
        conversationId: string;
        reply: string;
        pendingAction: Pending | null;
      }>('/ai/chat', {
        method: 'POST',
        body: JSON.stringify({
          message: text,
          conversationId,
          channel: 'pos',
          route: '/',
          module: 'pos',
        }),
      });
      setConversationId(res.conversationId);
      setTurns((t) => [...t, { role: 'assistant', content: res.reply }]);
      setPending(res.pendingAction);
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
        className="fixed bottom-4 right-4 z-40 h-11 rounded-full bg-zinc-900 px-4 text-sm font-semibold text-amber-400 shadow-lg"
      >
        AI Guide
      </button>
      {open ? (
        <div
          role="dialog"
          aria-labelledby={titleId}
          className="fixed bottom-20 right-4 z-40 flex h-[420px] w-[340px] flex-col overflow-hidden rounded-xl border border-zinc-700 bg-zinc-950 text-zinc-100 shadow-2xl"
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
              <p className="text-zinc-400">Ask about POS billing, menu items, or stock alerts.</p>
            ) : null}
            {turns.map((t, i) => (
              <div
                key={i}
                className={
                  t.role === 'user'
                    ? 'ml-6 rounded-lg bg-zinc-800 px-2 py-1.5'
                    : 'mr-4 rounded-lg bg-amber-950/40 px-2 py-1.5 text-amber-50'
                }
              >
                {t.content}
              </div>
            ))}
            {pending ? (
              <div className="rounded border border-amber-700 bg-amber-950/30 p-2 text-xs">
                <p className="font-semibold">{pending.summary}</p>
                <div className="mt-2 flex gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    className="rounded bg-amber-500 px-2 py-1 text-zinc-900"
                    onClick={async () => {
                      setBusy(true);
                      try {
                        await apiRequest(`/ai/actions/${pending.actionId}/approve`, {
                          method: 'POST',
                          body: '{}',
                        });
                        setPending(null);
                        setTurns((t) => [
                          ...t,
                          { role: 'assistant', content: 'Done — change saved and verified.' },
                        ]);
                      } finally {
                        setBusy(false);
                      }
                    }}
                  >
                    Approve
                  </button>
                  <button
                    type="button"
                    className="rounded border border-zinc-600 px-2 py-1"
                    onClick={async () => {
                      await apiRequest(`/ai/actions/${pending.actionId}/reject`, {
                        method: 'POST',
                        body: '{}',
                      });
                      setPending(null);
                    }}
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : null}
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
              className="rounded bg-amber-500 px-3 py-1.5 text-sm font-medium text-zinc-900 disabled:opacity-50"
            >
              Send
            </button>
          </form>
        </div>
      ) : null}
    </>
  );
}
