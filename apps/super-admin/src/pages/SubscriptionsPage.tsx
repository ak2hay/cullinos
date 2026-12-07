import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarPlus, CreditCard, Gift, IndianRupee, Settings2 } from 'lucide-react';
import { Button } from '@cullinos/ui';
import { inputClass, LabeledInput, Notice } from '@/components/common';
import {
  DataTable,
  DefinitionList,
  EntityAvatar,
  FilterSelect,
  FormDrawer,
  KpiCard,
  KpiGrid,
  PageHeader,
  RowActions,
  SearchInput,
  StatusPill,
} from '@/components/ui';
import { superAdminApi, type Tenant } from '@/lib/api';
import { PLAN_CHANGE_BILLING_EFFECT } from '@/lib/approval-effect';
import { formatDate, formatInr } from '@/lib/format';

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
import { openRazorpaySubscriptionCheckout } from '@/lib/razorpay-subscription-checkout';
import { ActivateComplimentaryDialog } from '@/pages/tenants/ActivateComplimentaryDialog';
import { ExtendTrialDialog } from '@/pages/tenants/ExtendTrialDialog';

const SUB_STATUSES = ['TRIAL', 'ACTIVE', 'PAST_DUE', 'SUSPENDED', 'CANCELLED'];

export function SubscriptionsPage() {
  const queryClient = useQueryClient();
  const [selected, setSelected] = useState<Tenant | null>(null);
  const [trialTenant, setTrialTenant] = useState<Tenant | null>(null);
  const [compTenant, setCompTenant] = useState<Tenant | null>(null);
  const [planSlug, setPlanSlug] = useState('enterprise');
  const [status, setStatus] = useState('ACTIVE');
  const [dates, setDates] = useState<DateValues>({ trialEndsAt: '', currentPeriodEnd: '', graceUntil: '' });
  const [message, setMessage] = useState<{ tone: 'info' | 'success' | 'error'; text: string } | null>(null);
  const [searchInput, setSearchInput] = useState('');
  const [q, setQ] = useState('');
  const [planFilter, setPlanFilter] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  useEffect(() => {
    const t = setTimeout(() => {
      setQ(searchInput.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [searchInput]);

  const list = useQuery({
    queryKey: ['super-admin', 'organizations', 'subs', page, pageSize, q, planFilter],
    queryFn: () => superAdminApi.listOrganizations(page, pageSize, { q: q || undefined, planSlug: planFilter || undefined }),
    placeholderData: keepPreviousData,
  });
  const analytics = useQuery({ queryKey: ['super-admin', 'analytics', '30d'], queryFn: () => superAdminApi.analyticsOverview('30d') });
  const { data: plans = [] } = useQuery({ queryKey: ['super-admin', 'plans'], queryFn: () => superAdminApi.listPlans() });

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
      setSelected(null);
      setMessage({ tone: 'success', text: 'Subscription updated successfully.' });
      queryClient.invalidateQueries({ queryKey: ['super-admin', 'organizations'] });
    },
  });

  const collectMutation = useMutation({
    mutationFn: (orgId: string) => superAdminApi.collectSubscription(orgId),
    onSuccess: async (result) => {
      queryClient.invalidateQueries({ queryKey: ['super-admin', 'organizations'] });
      if (result.keyId && result.razorpaySubId) {
        try {
          setMessage({ tone: 'info', text: 'Opening Razorpay Checkout…' });
          await openRazorpaySubscriptionCheckout({
            keyId: result.keyId,
            subscriptionId: result.razorpaySubId,
            description: 'Cullinos subscription',
            prefill: result.prefill,
          });
          setMessage({ tone: 'success', text: 'Payment submitted. Subscription will activate when Razorpay confirms.' });
        } catch (err) {
          setMessage({ tone: 'error', text: err instanceof Error ? err.message : 'Checkout failed' });
        }
        return;
      }
      if (result.shortUrl) {
        setMessage({ tone: 'info', text: `Razorpay checkout ready: ${result.shortUrl}` });
        window.open(result.shortUrl, '_blank', 'noopener,noreferrer');
        return;
      }
      setMessage({ tone: 'error', text: 'Razorpay subscription created but no checkout method was returned.' });
    },
    onError: (err: Error) => setMessage({ tone: 'error', text: err.message }),
  });

  function openManage(t: Tenant) {
    setSelected(t);
    setPlanSlug(t.plan ?? 'enterprise');
    setStatus(t.subscriptionStatus?.toUpperCase() ?? 'ACTIVE');
    setDates({
      trialEndsAt: toDateInput(t.trialEndsAt),
      currentPeriodEnd: toDateInput(t.currentPeriodEnd),
      graceUntil: toDateInput(t.graceUntil),
    });
    updateMutation.reset();
  }

  const saas = analytics.data?.saas;

  return (
    <div className="space-y-6">
      <PageHeader title="Subscriptions" description="Update tenant plans and collect Razorpay payments for Cullinos SaaS billing." />

      <KpiGrid>
        <KpiCard label="MRR" icon={IndianRupee} tone="indigo" value={saas ? formatInr(saas.mrr) : '…'} hint="Monthly recurring revenue" />
        <KpiCard label="ARR" icon={IndianRupee} tone="violet" value={saas ? formatInr(saas.arr) : '…'} />
        <KpiCard label="Trials" icon={CreditCard} tone="blue" value={saas?.trialCount ?? '…'} hint={`${saas?.trialsEndingSoon.length ?? 0} ending this week`} />
        <KpiCard label="Cancelled (30d)" icon={CreditCard} tone="rose" value={saas?.cancelledInRange ?? '…'} />
      </KpiGrid>

      {message ? (
        <Notice tone={message.tone}>
          {message.text}
          <button type="button" className="ml-3 text-xs font-medium underline" onClick={() => setMessage(null)}>
            Dismiss
          </button>
        </Notice>
      ) : null}

      <DataTable
        rows={list.data?.data ?? []}
        loading={list.isLoading}
        getRowKey={(t) => t.id}
        onRowClick={openManage}
        emptyMessage="No tenants found"
        toolbar={
          <>
            <SearchInput value={searchInput} onChange={setSearchInput} placeholder="Search name, slug, email…" />
            <FilterSelect
              aria-label="Plan"
              value={planFilter}
              onChange={(e) => {
                setPlanFilter(e.target.value);
                setPage(1);
              }}
              options={[{ value: '', label: 'All plans' }, ...plans.map((p) => ({ value: p.slug, label: p.name }))]}
            />
          </>
        }
        columns={[
          {
            key: 'org',
            header: 'Organization',
            cell: (t) => (
              <div className="flex items-center gap-3">
                <EntityAvatar name={t.name} seed={t.id} size={34} />
                <div className="min-w-0">
                  <p className="truncate font-medium">{t.name}</p>
                  <p className="truncate text-xs text-text-muted">{t.slug}</p>
                </div>
              </div>
            ),
          },
          {
            key: 'plan',
            header: 'Plan',
            cell: (t) => (
              <span className="capitalize">
                {t.planName ?? t.plan ?? '—'}
                {t.plan ? <span className="ml-1.5 text-xs text-text-muted">{t.billingCycle ?? 'monthly'}</span> : null}
              </span>
            ),
          },
          {
            key: 'sub',
            header: 'Subscription',
            cell: (t) =>
              t.subscriptionStatus ? (
                <div className="flex items-center gap-2">
                  <StatusPill status={t.subscriptionStatus.toLowerCase()} />
                  {t.isComplimentary ? <span className="rounded-md bg-violet-500/10 px-1.5 py-0.5 text-xs font-medium text-violet-600">Complimentary</span> : null}
                </div>
              ) : (
                <span className="text-text-muted">None</span>
              ),
          },
          { key: 'mrr', header: 'MRR', className: 'tabular-nums', cell: (t) => formatInr(t.mrrContribution ?? 0) },
          {
            key: 'renews',
            header: 'Renews / ends',
            cell: (t) => (
              <span className="text-text-secondary">
                {t.subscriptionStatus?.toLowerCase() === 'trial' ? `Trial ends ${formatDate(t.trialEndsAt)}` : formatDate(t.currentPeriodEnd)}
              </span>
            ),
          },
          {
            key: 'actions',
            header: '',
            className: 'text-right',
            cell: (t) => (
              <RowActions
                onView={() => openManage(t)}
                viewLabel="Manage"
                actions={[
                  { label: 'Collect payment', icon: CreditCard, disabled: collectMutation.isPending, onSelect: () => collectMutation.mutate(t.id) },
                  {
                    label: 'Extend trial',
                    icon: CalendarPlus,
                    disabled: t.subscriptionStatus?.toLowerCase() === 'active' && !t.isComplimentary,
                    onSelect: () => setTrialTenant(t),
                  },
                  { label: 'Activate without payment', icon: Gift, onSelect: () => setCompTenant(t) },
                ]}
              />
            ),
          },
        ]}
        pagination={{
          page,
          pageSize,
          total: list.data?.meta.total ?? 0,
          onPageChange: setPage,
          onPageSizeChange: (n) => {
            setPageSize(n);
            setPage(1);
          },
          itemLabel: 'tenants',
        }}
      />

      <FormDrawer
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected ? `Manage ${selected.name}` : 'Manage subscription'}
        description={`${PLAN_CHANGE_BILLING_EFFECT} This may require approval.`}
        submitLabel="Update subscription"
        loading={updateMutation.isPending}
        error={updateMutation.error}
        onSubmit={() => {
          if (!selected) return;
          // Send only edited dates so untouched timestamps keep their exact time.
          const dateChanges: Partial<Record<DateKey, string | null>> = {};
          for (const { key } of DATE_FIELDS) {
            const v = dates[key];
            if (v === toDateInput(selected[key])) continue;
            dateChanges[key] = v ? new Date(`${v}T23:59:59`).toISOString() : null;
          }
          updateMutation.mutate({ orgId: selected.id, planSlug, status, dateChanges });
        }}
        extraFooter={
          selected ? (
            <Button
              size="sm"
              variant="ghost"
              type="button"
              className="mr-auto gap-2"
              loading={collectMutation.isPending}
              onClick={() => collectMutation.mutate(selected.id)}
            >
              <CreditCard size={15} aria-hidden="true" />
              Collect payment
            </Button>
          ) : null
        }
      >
        {selected ? (
          <>
            <div className="rounded-xl border border-line-subtle bg-bg-elevated/50 p-4">
              <DefinitionList
                items={[
                  { label: 'Slug', value: <span className="font-mono text-xs">{selected.slug}</span> },
                  { label: 'Tenant status', value: <StatusPill status={selected.status ?? (selected.isActive ? 'active' : 'suspended')} /> },
                  { label: 'Outlets', value: selected.outletCount },
                  { label: 'Billing cycle', value: <span className="capitalize">{selected.billingCycle ?? 'monthly'}</span> },
                  { label: 'MRR contribution', value: formatInr(selected.mrrContribution ?? 0) },
                  { label: 'Grace until', value: formatDate(selected.graceUntil) },
                  { label: 'Last payment', value: <span className="font-mono text-xs">{selected.lastRazorpayPaymentId ?? '—'}</span> },
                ]}
              />
              <Link to={`/tenants/${selected.id}`} className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-accent hover:underline">
                <Settings2 size={14} aria-hidden="true" />
                Open tenant
              </Link>
            </div>
            <LabeledInput label="Plan">
              <select value={planSlug} onChange={(e) => setPlanSlug(e.target.value)} className={inputClass}>
                {plans.map((p) => (
                  <option key={p.id} value={p.slug}>
                    {p.visibility === 'private' ? 'Custom: ' : ''}
                    {p.name} ({formatInr(p.priceMonthly)}){p.visibility === 'private' ? ' (private)' : ''}
                  </option>
                ))}
              </select>
            </LabeledInput>
            <LabeledInput label="Subscription status">
              <select value={status} onChange={(e) => setStatus(e.target.value)} className={inputClass}>
                {SUB_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s.replace('_', ' ')}
                  </option>
                ))}
              </select>
            </LabeledInput>
            {DATE_FIELDS.map(({ key, label }) => (
              <LabeledInput key={key} label={label}>
                <input
                  type="date"
                  value={dates[key]}
                  onChange={(e) => setDates((d) => ({ ...d, [key]: e.target.value }))}
                  className={inputClass}
                />
              </LabeledInput>
            ))}
            <p className="text-xs text-text-muted">
              Access is blocked when status is SUSPENDED or CANCELLED, when a TRIAL passes its trial
              end, or when PAST_DUE passes grace. Clear a date to remove it.
            </p>
          </>
        ) : null}
      </FormDrawer>

      <ExtendTrialDialog
        tenant={trialTenant}
        onClose={() => setTrialTenant(null)}
        onDone={(end) => setMessage({ tone: 'success', text: `Trial extended to ${formatDate(end)}.` })}
      />
      <ActivateComplimentaryDialog tenant={compTenant} onClose={() => setCompTenant(null)} />
    </div>
  );
}
