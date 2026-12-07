import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { superAdminApi } from '@/lib/api';
import { openRazorpaySubscriptionCheckout } from '@/lib/razorpay-subscription-checkout';
import { formatInr } from '@cullinos/shared';

const DATE_FIELDS = [
  { key: 'trialEndsAt', label: 'Trial ends' },
  { key: 'currentPeriodEnd', label: 'Current period ends' },
  { key: 'graceUntil', label: 'Grace until' },
] as const;
type DateKey = (typeof DATE_FIELDS)[number]['key'];
type DateValues = Record<DateKey, string>;

/** ISO → local YYYY-MM-DD for <input type="date">. */
const toDateInput = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleDateString('en-CA') : '';

export function SubscriptionsPage() {
  const queryClient = useQueryClient();
  const [selectedOrgId, setSelectedOrgId] = useState<string | null>(null);
  const [planSlug, setPlanSlug] = useState('enterprise');
  const [status, setStatus] = useState('ACTIVE');
  const [dates, setDates] = useState<DateValues>({
    trialEndsAt: '',
    currentPeriodEnd: '',
    graceUntil: '',
  });
  const [message, setMessage] = useState<string | null>(null);
  const [searchInput, setSearchInput] = useState('');
  const [q, setQ] = useState('');

  useEffect(() => {
    const t = setTimeout(() => setQ(searchInput.trim()), 300);
    return () => clearTimeout(t);
  }, [searchInput]);

  const { data, isLoading } = useQuery({
    queryKey: ['super-admin', 'organizations', 'subs', q],
    queryFn: () => superAdminApi.listOrganizations(1, 100, { q: q || undefined }),
  });

  const { data: plans = [] } = useQuery({
    queryKey: ['super-admin', 'plans'],
    queryFn: () => superAdminApi.listPlans(),
  });

  const updateMutation = useMutation({
    mutationFn: ({
      orgId,
      planSlug: slug,
      status: s,
      dateChanges,
    }: {
      orgId: string;
      planSlug: string;
      status: string;
      dateChanges: Partial<Record<DateKey, string | null>>;
    }) => superAdminApi.manageSubscription(orgId, { planSlug: slug, status: s, ...dateChanges }),
    onSuccess: () => {
      setMessage('Subscription updated successfully.');
      queryClient.invalidateQueries({ queryKey: ['super-admin', 'organizations'] });
    },
    onError: (err: Error) => setMessage(err.message),
  });

  const collectMutation = useMutation({
    mutationFn: (orgId: string) => superAdminApi.collectSubscription(orgId),
    onSuccess: async (result) => {
      queryClient.invalidateQueries({ queryKey: ['super-admin', 'organizations'] });
      if (result.keyId && result.razorpaySubId) {
        try {
          setMessage('Opening Razorpay Checkout…');
          await openRazorpaySubscriptionCheckout({
            keyId: result.keyId,
            subscriptionId: result.razorpaySubId,
            description: 'Cullinos subscription',
            prefill: result.prefill,
          });
          setMessage('Payment submitted. Subscription will activate when Razorpay confirms.');
        } catch (err) {
          setMessage(err instanceof Error ? err.message : 'Checkout failed');
        }
        return;
      }
      if (result.shortUrl) {
        setMessage(`Razorpay checkout ready: ${result.shortUrl}`);
        window.open(result.shortUrl, '_blank', 'noopener,noreferrer');
        return;
      }
      setMessage('Razorpay subscription created but no checkout method was returned.');
    },
    onError: (err: Error) => setMessage(err.message),
  });

  const selected = data?.data.find((t) => t.id === selectedOrgId);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Subscription management</h1>
        <p className="mt-1 text-text-secondary">
          Search tenants, update plans, and collect Razorpay payments.
        </p>
      </div>

      {message ? (
        <div className="rounded-xl border border-line bg-bg-card px-4 py-3 text-sm text-text-secondary">
          {message}
          <button type="button" className="ml-3 text-xs underline" onClick={() => setMessage(null)}>
            Dismiss
          </button>
        </div>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-line-subtle bg-bg-card p-6">
          <h2 className="font-medium">Select tenant</h2>
          <input
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search name, slug, email…"
            className="mt-3 w-full rounded-lg border border-line bg-bg-elevated px-3 py-2 text-sm outline-none focus:border-brand-accent"
          />
          <ul className="mt-4 max-h-96 divide-y divide-line-subtle overflow-y-auto">
            {isLoading ? (
              <li className="py-4 text-sm text-text-muted">Loading…</li>
            ) : (data?.data ?? []).length === 0 ? (
              <li className="py-4 text-sm text-text-muted">No tenants found.</li>
            ) : (
              (data?.data ?? []).map((tenant) => (
                <li key={tenant.id}>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedOrgId(tenant.id);
                      setPlanSlug(tenant.plan ?? 'enterprise');
                      setStatus(tenant.subscriptionStatus?.toUpperCase() ?? 'ACTIVE');
                      setDates({
                        trialEndsAt: toDateInput(tenant.trialEndsAt),
                        currentPeriodEnd: toDateInput(tenant.currentPeriodEnd),
                        graceUntil: toDateInput(tenant.graceUntil),
                      });
                    }}
                    className={`w-full px-2 py-3 text-left text-sm transition hover:bg-hover ${
                      selectedOrgId === tenant.id ? 'bg-hover' : ''
                    }`}
                  >
                    <p className="font-medium">{tenant.name}</p>
                    <p className="text-xs text-text-muted">
                      {tenant.plan ?? 'No plan'} · {tenant.subscriptionStatus ?? '—'}
                      {tenant.mrrContribution
                        ? ` · ${formatInr(Number(tenant.mrrContribution) * 100)}/mo`
                        : ''}
                    </p>
                  </button>
                </li>
              ))
            )}
          </ul>
        </section>

        <section className="rounded-xl border border-line-subtle bg-bg-card p-6">
          <h2 className="font-medium">Tenant detail</h2>
          {selected ? (
            <div className="mt-4 space-y-4">
              <dl className="grid grid-cols-2 gap-3 text-sm">
                <div>
                  <dt className="text-text-muted">Slug</dt>
                  <dd className="font-mono">{selected.slug}</dd>
                </div>
                <div>
                  <dt className="text-text-muted">Status</dt>
                  <dd>{selected.isActive ? 'Active' : 'Suspended'}</dd>
                </div>
                <div>
                  <dt className="text-text-muted">Outlets</dt>
                  <dd>{selected.outletCount}</dd>
                </div>
                <div>
                  <dt className="text-text-muted">MRR contribution</dt>
                  <dd>{formatInr(Number(selected.mrrContribution ?? 0) * 100)}</dd>
                </div>
                <div>
                  <dt className="text-text-muted">Grace until</dt>
                  <dd>
                    {selected.graceUntil
                      ? new Date(selected.graceUntil).toLocaleDateString()
                      : '—'}
                  </dd>
                </div>
                <div>
                  <dt className="text-text-muted">Last payment id</dt>
                  <dd className="truncate font-mono text-xs">
                    {selected.lastRazorpayPaymentId ?? '—'}
                  </dd>
                </div>
              </dl>

              <Link
                to={`/tenants/${selected.id}`}
                className="inline-block text-sm text-brand-primary hover:underline"
              >
                Open tenant detail →
              </Link>

              <label className="block text-sm">
                <span className="text-text-muted">Plan</span>
                <select
                  value={planSlug}
                  onChange={(e) => setPlanSlug(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-line bg-bg-elevated px-3 py-2 outline-none focus:border-brand-accent"
                >
                  {plans.map((p) => (
                    <option key={p.id} value={p.slug}>
                      {p.visibility === 'private' ? 'Custom — ' : ''}
                      {p.name} ({formatInr(Number(p.priceMonthly) * 100)})
                      {p.visibility === 'private' ? ' (private)' : ''}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block text-sm">
                <span className="text-text-muted">Subscription status</span>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-line bg-bg-elevated px-3 py-2 outline-none focus:border-brand-accent"
                >
                  {['TRIAL', 'ACTIVE', 'PAST_DUE', 'SUSPENDED', 'CANCELLED'].map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </label>

              <div className="grid gap-3 sm:grid-cols-3">
                {DATE_FIELDS.map(({ key, label }) => (
                  <label key={key} className="block text-sm">
                    <span className="text-text-muted">{label}</span>
                    <input
                      type="date"
                      value={dates[key]}
                      onChange={(e) => setDates((d) => ({ ...d, [key]: e.target.value }))}
                      className="mt-1 w-full rounded-lg border border-line bg-bg-elevated px-3 py-2 outline-none focus:border-brand-accent"
                    />
                  </label>
                ))}
              </div>
              <p className="text-xs text-text-muted">
                Access is blocked when status is SUSPENDED or CANCELLED, when a TRIAL passes its
                trial end, or when PAST_DUE passes grace. Clear a date to remove it.
              </p>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={updateMutation.isPending}
                  onClick={() => {
                    // Send only edited dates so untouched timestamps keep their exact time.
                    const dateChanges: Partial<Record<DateKey, string | null>> = {};
                    for (const { key } of DATE_FIELDS) {
                      const v = dates[key];
                      if (v === toDateInput(selected[key])) continue;
                      dateChanges[key] = v ? new Date(`${v}T23:59:59`).toISOString() : null;
                    }
                    updateMutation.mutate({ orgId: selected.id, planSlug, status, dateChanges });
                  }}
                  className="rounded-lg bg-brand-primary px-4 py-2 text-sm font-medium text-on-brand disabled:opacity-60"
                >
                  {updateMutation.isPending ? 'Saving…' : 'Update subscription'}
                </button>
                <button
                  type="button"
                  disabled={collectMutation.isPending}
                  onClick={() => collectMutation.mutate(selected.id)}
                  className="rounded-lg border border-line px-4 py-2 text-sm hover:bg-hover disabled:opacity-60"
                >
                  {collectMutation.isPending ? 'Creating…' : 'Collect payment'}
                </button>
              </div>
            </div>
          ) : (
            <p className="mt-4 text-sm text-text-muted">Select a tenant to manage billing.</p>
          )}
        </section>
      </div>
    </div>
  );
}
