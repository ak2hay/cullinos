import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Button, PageHeader, cn } from '@cullinos/ui';
import { formatDateIst } from '@/lib/format';
import { CATEGORY_LABELS, STATUS_LABELS, supportApi, type TicketStatus } from '@/lib/support-api';

const TABS = [
  { id: 'open', label: 'Open' },
  { id: 'closed', label: 'Resolved & closed' },
  { id: 'all', label: 'All' },
] as const;

const STATUS_TONE: Record<TicketStatus, string> = {
  open: 'bg-sky-500/12 text-sky-700 dark:text-sky-300',
  in_progress: 'bg-indigo-500/12 text-indigo-700 dark:text-indigo-300',
  waiting_customer: 'bg-amber-500/12 text-amber-800 dark:text-amber-300',
  resolved: 'bg-emerald-500/12 text-emerald-800 dark:text-emerald-300',
  closed: 'bg-slate-500/12 text-slate-600 dark:text-slate-300',
};

export function SupportStatus({ status }: { status: TicketStatus }) {
  return (
    <span className={cn('inline-flex items-center rounded-md px-2 py-0.5 text-xs font-semibold', STATUS_TONE[status])}>
      {STATUS_LABELS[status] ?? status}
    </span>
  );
}

export function SupportHomePage() {
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [tab, setTab] = useState<(typeof TABS)[number]['id']>('open');
  const [mine, setMine] = useState(false);
  const [q, setQ] = useState('');

  useEffect(() => {
    const t = setTimeout(() => setDebounced(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  const articles = useQuery({
    queryKey: ['support', 'articles', debounced],
    queryFn: () => supportApi.articles({ q: debounced || undefined }),
  });
  const tickets = useQuery({
    queryKey: ['support', 'tickets', tab, mine, q],
    queryFn: () => supportApi.tickets({ status: tab === 'all' ? undefined : tab, mine, q: q.trim() || undefined }),
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Support"
        description="Search help articles or raise a ticket. Replies are emailed to you."
        actions={
          <Button type="button" onClick={() => navigate('/support/new')}>
            Raise a ticket
          </Button>
        }
      />

      <input
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="Search articles: printer, GST, menu import…"
        className="h-11 w-full rounded-xl border border-line bg-bg-card px-4 text-sm outline-none focus:border-accent focus:ring-2 focus:ring-accent/20"
      />

      <section className="overflow-hidden rounded-xl border border-line-subtle bg-bg-card">
        <h2 className="border-b border-line-subtle px-4 py-3 text-sm font-semibold">
          {debounced ? `Articles matching “${debounced}”` : 'Help articles'}
        </h2>
        {articles.isLoading ? <p className="px-4 py-8 text-center text-sm text-text-muted">Loading…</p> : null}
        {articles.error ? (
          <p className="px-4 py-8 text-center text-sm text-status-error">
            {articles.error instanceof Error ? articles.error.message : 'Could not load articles'}
          </p>
        ) : null}
        <ul className="divide-y divide-line-subtle">
          {(articles.data ?? []).map((a) => (
            <li key={a.id}>
              <Link to={`/support/kb/${a.slug}`} className="block px-4 py-3 hover:bg-hover">
                <p className="font-medium">{a.title}</p>
                <p className="line-clamp-1 text-sm text-text-secondary">{a.summary ?? CATEGORY_LABELS[a.category] ?? a.category}</p>
              </Link>
            </li>
          ))}
        </ul>
        {!articles.isLoading && !articles.error && (articles.data ?? []).length === 0 ? (
          <p className="px-4 py-8 text-center text-sm text-text-muted">No articles found.</p>
        ) : null}
      </section>

      <section className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-line p-0.5">
            {TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={cn(
                  'rounded-md px-3 py-1.5 text-sm',
                  tab === t.id ? 'bg-accent/15 font-medium text-accent' : 'text-text-secondary hover:text-text-primary',
                )}
              >
                {t.label}
              </button>
            ))}
          </div>
          <label className="inline-flex items-center gap-2 text-sm text-text-secondary">
            <input type="checkbox" checked={mine} onChange={(e) => setMine(e.target.checked)} />
            Only mine
          </label>
          <input
            className="h-9 w-full rounded-lg border border-line bg-bg-card px-3 text-sm outline-none focus:border-accent sm:ml-auto sm:w-64"
            placeholder="Search subject or TKT number"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
        <div className="overflow-hidden rounded-xl border border-line-subtle bg-bg-card">
          {tickets.error ? (
            <p className="px-4 py-8 text-center text-sm text-status-error">
              {tickets.error instanceof Error ? tickets.error.message : 'Could not load tickets'}
            </p>
          ) : null}
          <ul className="divide-y divide-line-subtle">
            {(tickets.data ?? []).map((t) => (
              <li key={t.id}>
                <Link to={`/support/${t.id}`} className="flex flex-wrap items-center gap-3 px-4 py-3 hover:bg-hover">
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{t.subject}</p>
                    <p className="truncate text-xs text-text-muted">
                      {t.ref} · {CATEGORY_LABELS[t.category] ?? t.category} · opened {formatDateIst(t.createdAt)} · {t.replyCount} replies
                    </p>
                  </div>
                  <SupportStatus status={t.status} />
                </Link>
              </li>
            ))}
          </ul>
          {tickets.isLoading ? <p className="px-4 py-8 text-center text-sm text-text-muted">Loading…</p> : null}
          {!tickets.isLoading && !tickets.error && (tickets.data ?? []).length === 0 ? (
            <p className="px-4 py-8 text-center text-sm text-text-muted">No tickets here.</p>
          ) : null}
        </div>
      </section>
    </div>
  );
}
