import { useMutation, useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Button, PageHeader } from '@cullinos/ui';
import { CATEGORY_LABELS, supportApi } from '@/lib/support-api';

const PRIORITIES = [
  { value: 'low', label: 'Low: question or minor issue' },
  { value: 'normal', label: 'Normal: something is not working right' },
  { value: 'high', label: 'High: service is blocked (orders, billing, POS down)' },
] as const;

const fieldClass =
  'h-10 w-full rounded-lg border border-line bg-bg-card px-3 text-sm outline-none focus:border-accent focus:ring-2 focus:ring-accent/20';

export function RaiseTicketPage() {
  const navigate = useNavigate();
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('general');
  const [priority, setPriority] = useState<(typeof PRIORITIES)[number]['value']>('normal');
  const [phone, setPhone] = useState('');
  const [debounced, setDebounced] = useState('');

  useEffect(() => {
    const t = setTimeout(() => setDebounced(subject.trim()), 400);
    return () => clearTimeout(t);
  }, [subject]);

  const suggestions = useQuery({
    queryKey: ['support', 'articles', 'suggest', debounced],
    queryFn: () => supportApi.articles({ q: debounced }),
    enabled: debounced.length >= 4,
  });

  const create = useMutation({
    mutationFn: () =>
      supportApi.create({ subject, description, category, priority, requesterPhone: phone.trim() || undefined }),
    onSuccess: (t) => navigate(`/support/${t.id}`, { replace: true, state: { created: true } }),
  });

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <PageHeader title="Raise a ticket" description="Tell us what is happening. You will get an email when our team replies." />
      <form
        className="space-y-4 rounded-xl border border-line-subtle bg-bg-card p-4"
        onSubmit={(e) => {
          e.preventDefault();
          create.mutate();
        }}
      >
        <label className="block space-y-1 text-sm">
          <span className="font-medium">Subject</span>
          <input
            required
            minLength={4}
            maxLength={200}
            className={fieldClass}
            placeholder="e.g. KOT printer stopped printing"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
          />
        </label>
        {(suggestions.data ?? []).length > 0 ? (
          <div className="rounded-lg border border-accent/30 bg-accent/5 p-3 text-sm">
            <p className="font-medium">These articles might help:</p>
            <ul className="mt-1 list-disc space-y-0.5 pl-5">
              {suggestions.data!.slice(0, 4).map((a) => (
                <li key={a.id}>
                  <Link to={`/support/kb/${a.slug}`} target="_blank" className="text-accent hover:underline">
                    {a.title}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block space-y-1 text-sm">
            <span className="font-medium">Category</span>
            <select className={fieldClass} value={category} onChange={(e) => setCategory(e.target.value)}>
              {Object.entries(CATEGORY_LABELS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
          <label className="block space-y-1 text-sm">
            <span className="font-medium">How urgent is it?</span>
            <select className={fieldClass} value={priority} onChange={(e) => setPriority(e.target.value as typeof priority)}>
              {PRIORITIES.map((p) => (
                <option key={p.value} value={p.value}>
                  {p.label}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label className="block space-y-1 text-sm">
          <span className="font-medium">Description</span>
          <span className="block text-xs text-text-muted">Include steps, the outlet, and order numbers if you have them.</span>
          <textarea
            required
            minLength={10}
            className="min-h-40 w-full rounded-lg border border-line bg-bg-card px-3 py-2 text-sm outline-none focus:border-accent focus:ring-2 focus:ring-accent/20"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </label>
        <label className="block space-y-1 text-sm">
          <span className="font-medium">Contact phone (optional)</span>
          <input className={fieldClass} value={phone} onChange={(e) => setPhone(e.target.value)} />
        </label>
        {create.error ? (
          <p className="rounded-lg bg-status-error/10 px-3 py-2 text-sm text-status-error">
            {create.error instanceof Error ? create.error.message : 'Could not submit the ticket'}
          </p>
        ) : null}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={() => navigate('/support')}>
            Cancel
          </Button>
          <Button type="submit" loading={create.isPending}>
            Submit ticket
          </Button>
        </div>
      </form>
    </div>
  );
}
