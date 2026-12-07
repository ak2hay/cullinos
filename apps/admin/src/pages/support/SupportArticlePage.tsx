import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { formatDateIst } from '@/lib/format';
import { CATEGORY_LABELS, supportApi } from '@/lib/support-api';

export function SupportArticlePage() {
  const { slug = '' } = useParams();
  const query = useQuery({
    queryKey: ['support', 'article', slug],
    queryFn: () => supportApi.article(slug),
    enabled: Boolean(slug),
  });
  const a = query.data;
  if (query.isLoading) return <p className="text-sm text-text-muted">Loading…</p>;
  if (!a) {
    return (
      <p className="text-sm text-status-error">
        {query.error instanceof Error ? query.error.message : 'Article not found'}
      </p>
    );
  }
  const paragraphs = a.body.split(/\n{2,}/);
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Link to="/support" className="inline-flex items-center gap-1 text-xs text-text-muted hover:text-text-primary">
        <ArrowLeft size={14} aria-hidden="true" />
        Support
      </Link>
      <div>
        <p className="text-xs font-medium uppercase tracking-wide text-accent">{CATEGORY_LABELS[a.category] ?? a.category}</p>
        <h1 className="font-display text-2xl font-semibold">{a.title}</h1>
        <p className="mt-1 text-xs text-text-muted">Updated {formatDateIst(a.updatedAt)}</p>
      </div>
      <article className="space-y-4 rounded-xl border border-line-subtle bg-bg-card p-4 text-sm leading-relaxed">
        {paragraphs.map((p, i) => (
          <p key={i} className="whitespace-pre-wrap">
            {p}
          </p>
        ))}
      </article>
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line-subtle bg-bg-card p-4 text-sm">
        <span className="text-text-secondary">Still stuck?</span>
        <Link
          to="/support/new"
          className="inline-flex h-9 items-center rounded-lg bg-brand-primary px-3 text-sm font-medium text-on-brand hover:bg-brand-primary-dark"
        >
          Raise a ticket
        </Link>
      </div>
    </div>
  );
}
