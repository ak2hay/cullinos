import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { ArrowLeft, Star } from 'lucide-react';
import { Button, cn } from '@cullinos/ui';
import { formatDateIst } from '@/lib/format';
import { CATEGORY_LABELS, parseAttachmentLines, supportApi, type SupportTicketDetail } from '@/lib/support-api';
import { SupportStatus } from './SupportHomePage';

const OPEN = ['open', 'in_progress', 'waiting_customer'];

function errText(err: unknown, fallback: string) {
  return err instanceof Error ? err.message : fallback;
}

function AttachmentLinks({ items }: { items: { name: string; url: string }[] | null | undefined }) {
  if (!items?.length) return null;
  return (
    <ul className="mt-2 flex flex-wrap gap-2">
      {items.map((a) => (
        <li key={a.url}>
          <a
            href={a.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex max-w-[16rem] truncate rounded-md border border-line px-2 py-1 text-xs text-accent hover:bg-hover"
          >
            {a.name}
          </a>
        </li>
      ))}
    </ul>
  );
}

function Rating({ t, onSaved }: { t: SupportTicketDetail; onSaved: (d: SupportTicketDetail) => void }) {
  const [score, setScore] = useState(t.satisfaction ?? 0);
  const [comment, setComment] = useState(t.satisfactionComment ?? '');
  const rate = useMutation({ mutationFn: () => supportApi.rate(t.id, score, comment || undefined), onSuccess: onSaved });
  return (
    <section className="rounded-xl border border-line-subtle bg-bg-card p-4">
      <h2 className="text-sm font-semibold">{t.satisfaction ? 'Your rating' : 'How did we do?'}</h2>
      <div className="mt-2 flex gap-1" role="radiogroup" aria-label="Rating">
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" role="radio" aria-checked={score === n} aria-label={`${n} star`} onClick={() => setScore(n)}>
            <Star size={24} className={n <= score ? 'fill-amber-400 text-amber-400' : 'text-line-strong'} aria-hidden="true" />
          </button>
        ))}
      </div>
      <textarea
        className="mt-3 min-h-16 w-full rounded-lg border border-line bg-bg-card px-3 py-2 text-sm outline-none focus:border-accent"
        placeholder="Anything we could do better? (optional)"
        value={comment}
        onChange={(e) => setComment(e.target.value)}
      />
      <div className="mt-2 flex items-center justify-between">
        {rate.isSuccess ? <span className="text-xs text-status-success">Thanks for the feedback.</span> : <span />}
        <Button size="sm" disabled={!score} loading={rate.isPending} onClick={() => rate.mutate()}>
          {t.satisfaction ? 'Update rating' : 'Submit rating'}
        </Button>
      </div>
      {rate.error ? <p className="mt-2 text-sm text-status-error">{errText(rate.error, 'Could not save the rating')}</p> : null}
    </section>
  );
}

export function SupportTicketPage() {
  const { id = '' } = useParams();
  const location = useLocation();
  const created = (location.state as { created?: boolean } | null)?.created;
  const qc = useQueryClient();
  const [body, setBody] = useState('');
  const [links, setLinks] = useState('');
  const key = ['support', 'ticket', id];
  const query = useQuery({ queryKey: key, queryFn: () => supportApi.ticket(id), enabled: Boolean(id), refetchInterval: 30_000 });
  const apply = (d: SupportTicketDetail) => {
    qc.setQueryData(key, d);
    qc.invalidateQueries({ queryKey: ['support', 'tickets'] });
  };
  const reply = useMutation({
    mutationFn: () => supportApi.comment(id, { body: body.trim(), attachments: parseAttachmentLines(links) }),
    onSuccess: (d) => {
      apply(d);
      setBody('');
      setLinks('');
    },
  });
  const status = useMutation({
    mutationFn: (action: 'close' | 'reopen') => supportApi.setStatus(id, action),
    onSuccess: apply,
  });

  const t = query.data;
  if (query.isLoading) return <p className="text-sm text-text-muted">Loading…</p>;
  if (!t) return <p className="text-sm text-status-error">{errText(query.error, 'Ticket not found')}</p>;
  const isOpen = OPEN.includes(t.status);

  return (
    <div className="space-y-4">
      <div>
        <Link to="/support" className="inline-flex items-center gap-1 text-xs text-text-muted hover:text-text-primary">
          <ArrowLeft size={14} aria-hidden="true" />
          All tickets
        </Link>
        <div className="mt-1 flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="font-mono text-xs text-text-muted">{t.ref}</p>
            <h1 className="font-display text-xl font-semibold">{t.subject}</h1>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-text-muted">
              <SupportStatus status={t.status} />
              <span>{CATEGORY_LABELS[t.category] ?? t.category}</span>
              <span>· Opened {formatDateIst(t.createdAt)}</span>
              {t.assigneeName ? <span>· Handled by {t.assigneeName}</span> : null}
            </div>
          </div>
          {isOpen ? (
            <Button
              size="sm"
              variant="secondary"
              loading={status.isPending}
              onClick={() => {
                if (window.confirm('Close this ticket? You can reopen it later.')) status.mutate('close');
              }}
            >
              Close ticket
            </Button>
          ) : (
            <Button size="sm" variant="secondary" loading={status.isPending} onClick={() => status.mutate('reopen')}>
              Reopen ticket
            </Button>
          )}
        </div>
      </div>

      {created ? (
        <p className="rounded-lg bg-status-success/10 px-3 py-2 text-sm text-status-success">
          Ticket submitted. We will email you when our team replies.
        </p>
      ) : null}
      {t.status === 'waiting_customer' ? (
        <p className="rounded-lg bg-accent/10 px-3 py-2 text-sm">Our team is waiting for your reply.</p>
      ) : null}
      {status.error ? <p className="text-sm text-status-error">{errText(status.error, 'Could not update the ticket')}</p> : null}

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <section className="rounded-xl border border-line-subtle bg-bg-card p-4">
            <h2 className="text-sm font-semibold">Conversation</h2>
            <ol className="mt-3 space-y-4">
              <li className="rounded-lg border border-line-subtle p-3">
                <p className="text-xs text-text-muted">
                  <span className="font-semibold text-text-primary">{t.requesterName ?? 'You'}</span> · {formatDateIst(t.createdAt)}
                </p>
                <p className="mt-1.5 whitespace-pre-wrap text-sm">{t.description}</p>
              </li>
              {t.comments.map((c) => (
                <li
                  key={c.id}
                  className={cn('rounded-lg border p-3', c.fromCustomer ? 'border-line-subtle' : 'border-accent/30 bg-accent/5')}
                >
                  <p className="text-xs text-text-muted">
                    <span className="font-semibold text-text-primary">{c.authorName}</span> · {formatDateIst(c.createdAt)}
                  </p>
                  <p className="mt-1.5 whitespace-pre-wrap text-sm">{c.body}</p>
                  <AttachmentLinks items={c.attachments} />
                </li>
              ))}
            </ol>
          </section>

          {t.status !== 'closed' ? (
            <section className="space-y-3 rounded-xl border border-line-subtle bg-bg-card p-4">
              <h2 className="text-sm font-semibold">Reply</h2>
              <textarea
                className="min-h-28 w-full rounded-lg border border-line bg-bg-card px-3 py-2 text-sm outline-none focus:border-accent"
                placeholder="Add more detail or answer our team's question…"
                value={body}
                onChange={(e) => setBody(e.target.value)}
              />
              <label className="block space-y-1 text-sm">
                <span className="font-medium">Links to screenshots or files (optional)</span>
                <span className="block text-xs text-text-muted">One per line: Bill photo | https://…</span>
                <textarea
                  className="min-h-14 w-full rounded-lg border border-line bg-bg-card px-3 py-2 text-sm outline-none focus:border-accent"
                  value={links}
                  onChange={(e) => setLinks(e.target.value)}
                />
              </label>
              <div className="flex justify-end">
                <Button size="sm" loading={reply.isPending} disabled={!body.trim()} onClick={() => reply.mutate()}>
                  Send reply
                </Button>
              </div>
              {reply.error ? <p className="text-sm text-status-error">{errText(reply.error, 'Could not send the reply')}</p> : null}
            </section>
          ) : null}
        </div>

        <div className="space-y-4">
          <section className="rounded-xl border border-line-subtle bg-bg-card p-4">
            <h2 className="text-sm font-semibold">Details</h2>
            <dl className="mt-3 space-y-3 text-sm">
              <div>
                <dt className="text-xs text-text-muted">Status</dt>
                <dd>
                  <SupportStatus status={t.status} />
                </dd>
              </div>
              <div>
                <dt className="text-xs text-text-muted">Raised by</dt>
                <dd>{t.requesterName ?? '—'}</dd>
                <dd className="text-xs text-text-muted">{t.requesterEmail}</dd>
              </div>
              <div>
                <dt className="text-xs text-text-muted">Last update</dt>
                <dd>{formatDateIst(t.updatedAt)}</dd>
              </div>
              {t.resolvedAt ? (
                <div>
                  <dt className="text-xs text-text-muted">Resolved</dt>
                  <dd>{formatDateIst(t.resolvedAt)}</dd>
                </div>
              ) : null}
            </dl>
          </section>
          {!isOpen ? <Rating key={`${t.id}-${t.satisfaction ?? 0}`} t={t} onSaved={apply} /> : null}
        </div>
      </div>
    </div>
  );
}
