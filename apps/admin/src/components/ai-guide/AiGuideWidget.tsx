import { useEffect, useId, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import {
  aiApprove,
  aiChat,
  aiCompleteLesson,
  aiFeedback,
  aiProgress,
  aiReject,
  type AiPendingAction,
  type AiProgressResponse,
} from '../../lib/ai-guide-api';

type ChatTurn = { role: 'user' | 'assistant'; content: string };

function moduleFromPath(pathname: string): string {
  const seg = pathname.split('/').filter(Boolean)[0] || 'dashboard';
  return seg;
}

export function AiGuideWidget({ channel = 'admin' }: { channel?: string }) {
  const location = useLocation();
  const titleId = useId();
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<'chat' | 'learn'>('chat');
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [conversationId, setConversationId] = useState<string | undefined>();
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [pending, setPending] = useState<AiPendingAction | null>(null);
  const [sources, setSources] = useState<AiChatResponseSources>([]);
  const [progress, setProgress] = useState<AiProgressResponse | null>(null);
  const [walkthrough, setWalkthrough] = useState<{
    lessonId: string;
    step: number;
    steps: string[];
    title: string;
  } | null>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open || tab !== 'learn') return;
    aiProgress()
      .then(setProgress)
      .catch(() => setProgress(null));
  }, [open, tab]);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [turns, pending, open]);

  async function send(message: string) {
    const text = message.trim();
    if (!text || busy) return;
    setBusy(true);
    setError(null);
    setTurns((t) => [...t, { role: 'user', content: text }]);
    setInput('');
    try {
      const res = await aiChat({
        message: text,
        conversationId,
        channel,
        route: location.pathname,
        module: moduleFromPath(location.pathname),
      });
      setConversationId(res.conversationId);
      setTurns((t) => [...t, { role: 'assistant', content: res.reply }]);
      setPending(res.pendingAction);
      setSources(res.sources ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'AI Guide unavailable');
      setTurns((t) => [
        ...t,
        {
          role: 'assistant',
          content: 'AI Guide is temporarily unavailable. You can keep using Cullinos.',
        },
      ]);
    } finally {
      setBusy(false);
    }
  }

  async function onApprove() {
    if (!pending || busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await aiApprove(pending.actionId);
      setPending(null);
      setTurns((t) => [
        ...t,
        {
          role: 'assistant',
          content:
            res.status === 'succeeded'
              ? 'Done — the change was saved and verified.'
              : `Action finished with status: ${res.status}`,
        },
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Approval failed');
    } finally {
      setBusy(false);
    }
  }

  async function onReject() {
    if (!pending || busy) return;
    setBusy(true);
    try {
      await aiReject(pending.actionId);
      setPending(null);
      setTurns((t) => [...t, { role: 'assistant', content: 'Cancelled. No changes were made.' }]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not cancel');
    } finally {
      setBusy(false);
    }
  }

  const highlightSelector = walkthrough
    ? `[data-ai-guide="${walkthrough.lessonId}"]`
    : null;

  useEffect(() => {
    if (!highlightSelector) return;
    const el = document.querySelector(highlightSelector);
    if (!el) return;
    el.classList.add('ring-2', 'ring-amber-500', 'ring-offset-2');
    return () => el.classList.remove('ring-2', 'ring-amber-500', 'ring-offset-2');
  }, [highlightSelector, walkthrough?.step]);

  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? titleId : undefined}
        onClick={() => setOpen((v) => !v)}
        className="fixed bottom-5 right-5 z-40 flex h-12 w-12 items-center justify-center rounded-full bg-[#0F0F1A] text-sm font-semibold text-amber-400 shadow-lg hover:bg-black focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500"
      >
        AI
      </button>

      {open ? (
        <div
          role="dialog"
          aria-labelledby={titleId}
          className="fixed bottom-20 right-5 z-40 flex h-[min(70vh,560px)] w-[min(100vw-2rem,380px)] flex-col overflow-hidden rounded-xl border border-stone-200 bg-white shadow-2xl"
        >
          <header className="flex items-center justify-between border-b border-stone-200 bg-[#0F0F1A] px-3 py-2 text-white">
            <div>
              <h2 id={titleId} className="text-sm font-semibold tracking-wide">
                Cullinos AI Guide
              </h2>
              <p className="text-[11px] text-stone-300">Context: {location.pathname}</p>
            </div>
            <button
              type="button"
              className="rounded px-2 py-1 text-xs text-stone-300 hover:bg-white/10"
              onClick={() => setOpen(false)}
            >
              Close
            </button>
          </header>

          <div className="flex gap-1 border-b border-stone-100 px-2 py-1">
            <button
              type="button"
              className={`rounded px-2 py-1 text-xs ${tab === 'chat' ? 'bg-amber-100 text-amber-900' : 'text-stone-600'}`}
              onClick={() => setTab('chat')}
            >
              Chat
            </button>
            <button
              type="button"
              className={`rounded px-2 py-1 text-xs ${tab === 'learn' ? 'bg-amber-100 text-amber-900' : 'text-stone-600'}`}
              onClick={() => setTab('learn')}
            >
              Learn
            </button>
          </div>

          {tab === 'chat' ? (
            <>
              <div ref={listRef} className="min-h-0 flex-1 space-y-2 overflow-y-auto p-3 text-sm">
                {turns.length === 0 ? (
                  <div className="space-y-2 text-stone-600">
                    <p>Ask how to use Cullinos, or describe a menu change.</p>
                    <div className="flex flex-wrap gap-1">
                      {['How do I add a menu item?', 'Show low stock', "Today's sales"].map((q) => (
                        <button
                          key={q}
                          type="button"
                          className="rounded-full border border-stone-200 px-2 py-1 text-[11px] hover:bg-stone-50"
                          onClick={() => send(q)}
                        >
                          {q}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : null}
                {turns.map((t, i) => (
                  <div
                    key={`${t.role}-${i}`}
                    className={
                      t.role === 'user'
                        ? 'ml-6 rounded-lg bg-stone-100 px-2 py-1.5'
                        : 'mr-4 rounded-lg bg-amber-50 px-2 py-1.5 text-stone-800'
                    }
                  >
                    {t.content}
                  </div>
                ))}
                {sources.length ? (
                  <p className="text-[11px] text-stone-500">
                    Sources: {sources.map((s) => s.title).join(' · ')}
                  </p>
                ) : null}
                {pending ? (
                  <div className="rounded-lg border border-amber-300 bg-amber-50 p-2">
                    <p className="text-xs font-semibold text-amber-950">Needs your approval</p>
                    <p className="mt-1 text-xs text-stone-800">{pending.summary}</p>
                    {pending.before || pending.after ? (
                      <pre className="mt-2 max-h-28 overflow-auto rounded bg-white/80 p-1 text-[10px] text-stone-700">
                        {JSON.stringify({ before: pending.before, after: pending.after }, null, 2)}
                      </pre>
                    ) : null}
                    <div className="mt-2 flex gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={onApprove}
                        className="rounded bg-[#0F0F1A] px-2 py-1 text-xs text-amber-400 disabled:opacity-50"
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={onReject}
                        className="rounded border border-stone-300 px-2 py-1 text-xs disabled:opacity-50"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : null}
                {error ? <p className="text-xs text-red-600">{error}</p> : null}
              </div>
              <form
                className="flex gap-2 border-t border-stone-200 p-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  void send(input);
                }}
              >
                <label className="sr-only" htmlFor="ai-guide-input">
                  Message
                </label>
                <input
                  id="ai-guide-input"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  disabled={busy}
                  placeholder="Ask Cullinos…"
                  className="min-w-0 flex-1 rounded border border-stone-300 px-2 py-1.5 text-sm"
                />
                <button
                  type="submit"
                  disabled={busy || !input.trim()}
                  className="rounded bg-amber-500 px-3 py-1.5 text-sm font-medium text-[#0F0F1A] disabled:opacity-50"
                >
                  Send
                </button>
              </form>
              {conversationId ? (
                <div className="flex justify-end gap-2 border-t border-stone-100 px-2 py-1">
                  <button
                    type="button"
                    className="text-[10px] text-stone-500 hover:underline"
                    onClick={() => void aiFeedback({ conversationId, helpful: true })}
                  >
                    Helpful
                  </button>
                  <button
                    type="button"
                    className="text-[10px] text-stone-500 hover:underline"
                    onClick={() => void aiFeedback({ conversationId, helpful: false })}
                  >
                    Not helpful
                  </button>
                </div>
              ) : null}
            </>
          ) : (
            <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-3 text-sm">
              {walkthrough ? (
                <div className="space-y-2 rounded-lg border border-stone-200 p-2">
                  <p className="font-medium">{walkthrough.title}</p>
                  <p className="text-xs text-stone-600">
                    Step {walkthrough.step + 1} of {walkthrough.steps.length}
                  </p>
                  <p>{walkthrough.steps[walkthrough.step]}</p>
                  <p className="text-[11px] text-stone-500">
                    Tip: pages may highlight a target if marked for this lesson; otherwise follow the
                    text.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      className="rounded border px-2 py-1 text-xs"
                      disabled={walkthrough.step === 0}
                      onClick={() =>
                        setWalkthrough((w) => (w ? { ...w, step: Math.max(0, w.step - 1) } : w))
                      }
                    >
                      Back
                    </button>
                    <button
                      type="button"
                      className="rounded border px-2 py-1 text-xs"
                      onClick={() => {
                        if (!walkthrough) return;
                        if (walkthrough.step >= walkthrough.steps.length - 1) {
                          void aiCompleteLesson(walkthrough.lessonId).then(() => {
                            setWalkthrough(null);
                            return aiProgress().then(setProgress);
                          });
                        } else {
                          setWalkthrough({ ...walkthrough, step: walkthrough.step + 1 });
                        }
                      }}
                    >
                      {walkthrough.step >= walkthrough.steps.length - 1 ? 'Mark complete' : 'Next'}
                    </button>
                    <button
                      type="button"
                      className="rounded px-2 py-1 text-xs text-stone-500"
                      onClick={() => setWalkthrough(null)}
                    >
                      Exit
                    </button>
                  </div>
                </div>
              ) : null}
              {(progress?.lessons ?? []).map((lesson) => (
                <div key={lesson.id} className="rounded-lg border border-stone-200 p-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-medium">{lesson.title}</p>
                      <p className="text-xs text-stone-600">{lesson.objective}</p>
                    </div>
                    <span className="text-[10px] uppercase text-stone-500">{lesson.status}</span>
                  </div>
                  <button
                    type="button"
                    className="mt-2 rounded bg-stone-100 px-2 py-1 text-xs"
                    onClick={() =>
                      setWalkthrough({
                        lessonId: lesson.id,
                        step: 0,
                        steps: lesson.steps,
                        title: lesson.title,
                      })
                    }
                  >
                    Start walkthrough
                  </button>
                </div>
              ))}
              {!progress ? <p className="text-xs text-stone-500">Loading lessons…</p> : null}
            </div>
          )}
        </div>
      ) : null}
    </>
  );
}

type AiChatResponseSources = Array<{ title: string; module: string; sourceUri?: string | null }>;
