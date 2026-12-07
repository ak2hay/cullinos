import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Button } from '@cullinos/ui';
import { Notice, inputClass } from '@/components/common';
import { errorMessage } from '@/lib/api';
import { formatDateTime, personName } from '@/lib/format';
import { agentApi, type ApprovalRequest } from '@/lib/support-api';

type Box = 'pending_for_me' | 'mine';

export function AgentApprovalsPage() {
  const qc = useQueryClient();
  const [box, setBox] = useState<Box>('pending_for_me');
  const query = useInfiniteQuery({
    queryKey: ['agent', 'approvals', box],
    queryFn: ({ pageParam }) => agentApi.approvals({ box, cursor: pageParam ?? undefined }),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
  });
  const rows = query.data?.pages.flatMap((p) => p.data) ?? [];
  const refresh = () => qc.invalidateQueries({ queryKey: ['agent', 'approvals'] });

  return (
    <div className="space-y-4">
      <div>
        <h1 className="font-display text-xl font-semibold">Approvals</h1>
        <p className="text-sm text-text-secondary">
          A request waits here until the requester’s reporting manager approves it—or an owner, if needed. It does not
          run before that.
        </p>
      </div>
      <div className="flex gap-2" role="tablist" aria-label="Approval boxes">
        {(
          [
            ['pending_for_me', 'Waiting for me'],
            ['mine', 'My requests'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={box === id}
            className={`rounded-lg px-3 py-1.5 text-sm ${box === id ? 'bg-accent/15 font-medium text-accent' : 'text-text-secondary hover:bg-hover'}`}
            onClick={() => setBox(id)}
          >
            {label}
          </button>
        ))}
      </div>
      {query.error ? <Notice tone="error">{errorMessage(query.error)}</Notice> : null}
      {query.isLoading ? <p className="text-sm text-text-muted">Loading…</p> : null}
      {!query.isLoading && rows.length === 0 ? (
        <p className="text-sm text-text-muted">{box === 'pending_for_me' ? 'Nothing is waiting for you.' : 'You have not submitted a request.'}</p>
      ) : null}
      <ul className="space-y-3">
        {rows.map((row) => (
          <li key={row.id}>
            <ApprovalCard row={row} canDecide={box === 'pending_for_me' && row.status === 'pending'} onDone={refresh} />
          </li>
        ))}
      </ul>
      {query.hasNextPage ? (
        <Button size="sm" variant="secondary" loading={query.isFetchingNextPage} onClick={() => query.fetchNextPage()}>
          Load more
        </Button>
      ) : null}
    </div>
  );
}

function ApprovalCard({ row, canDecide, onDone }: { row: ApprovalRequest; canDecide: boolean; onDone: () => void }) {
  const [comment, setComment] = useState('');
  const [rejecting, setRejecting] = useState(false);
  const decide = useMutation({
    mutationFn: (decision: 'approved' | 'rejected') => agentApi.decideApproval(row.id, decision, comment.trim() || undefined),
    onSuccess: () => {
      setComment('');
      setRejecting(false);
      onDone();
    },
  });
  return (
    <article className="space-y-2 rounded-xl border border-line-subtle bg-bg-card p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-medium">{row.title}</h2>
        <span className="font-mono text-xs text-text-muted">{row.ref}</span>
      </div>
      <p className="whitespace-pre-wrap text-sm text-text-secondary">{row.justification}</p>
      <p className="text-xs text-text-muted">
        {personName(row.requestedBy)} · {formatDateTime(row.createdAt)} · {row.status}
        {row.status === 'pending' ? ` · until ${formatDateTime(row.expiresAt)}` : ''}
      </p>
      <p className="text-xs text-text-muted">
        Approvers:{' '}
        {row.approvers?.length ? row.approvers.map((a) => personName(a)).join(', ') : '—'}
      </p>
      {canDecide ? (
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" loading={decide.isPending && decide.variables === 'approved'} onClick={() => decide.mutate('approved')}>
            Approve
          </Button>
          {rejecting ? (
            <>
              <input
                className={`${inputClass} w-64`}
                placeholder="Why this is rejected"
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                aria-label="Rejection comment"
              />
              <Button
                size="sm"
                variant="secondary"
                loading={decide.isPending && decide.variables === 'rejected'}
                disabled={comment.trim().length === 0}
                onClick={() => decide.mutate('rejected')}
              >
                Reject
              </Button>
            </>
          ) : (
            <Button size="sm" variant="ghost" onClick={() => setRejecting(true)}>
              Reject
            </Button>
          )}
        </div>
      ) : null}
      {decide.error ? <Notice tone="error">{errorMessage(decide.error)}</Notice> : null}
    </article>
  );
}
