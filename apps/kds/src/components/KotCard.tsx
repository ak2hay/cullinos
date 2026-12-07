import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Button, colors } from '@cullinos/ui';
import type { KitchenDisplayData, Kot, KotItemStatus } from '@/lib/api';
import { kitchenApi } from '@/lib/api';
import { OrderTimer } from './OrderTimer';

const statusStyles: Record<string, { border: string; badge: string; label: string }> = {
  NEW: {
    border: 'border-status-new',
    badge: 'bg-status-new/20 text-status-new',
    label: 'NEW',
  },
  PREPARING: {
    border: 'border-status-preparing',
    badge: 'bg-status-preparing/20 text-status-preparing',
    label: 'PREPARING',
  },
  READY: {
    border: 'border-status-ready',
    badge: 'bg-status-ready/20 text-status-ready',
    label: 'READY',
  },
  SERVED: {
    border: 'border-text-muted',
    badge: 'bg-hover-strong text-text-muted',
    label: 'SERVED',
  },
};

/** Served tickets leave the board; other bumps move every open item to the new status. */
function bumpKotInDisplay(
  data: KitchenDisplayData,
  kotId: string,
  status: KotItemStatus,
): KitchenDisplayData {
  const bump = (kots: Kot[]): Kot[] =>
    status === 'SERVED'
      ? kots.filter((k) => k.id !== kotId)
      : kots.map((k) =>
          k.id === kotId
            ? {
                ...k,
                status,
                items: k.items.map((i) => (i.status === 'SERVED' ? i : { ...i, status })),
              }
            : k,
        );
  return {
    ...data,
    allKots: bump(data.allKots),
    stations: data.stations.map((s) => ({ ...s, kots: bump(s.kots) })),
  };
}

function nextStatus(current: string): KotItemStatus | null {
  if (current === 'NEW') return 'PREPARING';
  if (current === 'PREPARING') return 'READY';
  if (current === 'READY') return 'SERVED';
  return null;
}

interface KotCardProps {
  kot: Kot;
  outletId: string;
}

export function KotCard({ kot, outletId }: KotCardProps) {
  const queryClient = useQueryClient();
  const style = statusStyles[kot.status] ?? statusStyles.NEW;
  const tableLabel = kot.order.table?.name ?? kot.order.orderType;
  const token = !kot.order.table && kot.order.pickupCode ? kot.order.pickupCode : null;

  const displayKey = ['kitchen-display', outletId];
  const updateMutation = useMutation({
    mutationFn: (status: KotItemStatus) => kitchenApi.updateKotStatus(kot.id, status),
    onMutate: async (status) => {
      await queryClient.cancelQueries({ queryKey: displayKey });
      const previous = queryClient.getQueriesData<KitchenDisplayData>({ queryKey: displayKey });
      queryClient.setQueriesData<KitchenDisplayData>({ queryKey: displayKey }, (data) =>
        data ? bumpKotInDisplay(data, kot.id, status) : data,
      );
      return { previous };
    },
    onError: (_err, _status, context) => {
      for (const [key, data] of context?.previous ?? []) queryClient.setQueryData(key, data);
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: displayKey });
    },
  });

  function bumpAllItems() {
    const next = nextStatus(kot.status);
    if (next) updateMutation.mutate(next);
  }

  const next = nextStatus(kot.status);
  const actionError =
    updateMutation.error instanceof Error
      ? updateMutation.error.message
      : updateMutation.isError
        ? 'Failed to update ticket'
        : null;

  return (
    <article
      className={`flex min-h-[280px] flex-col rounded-2xl border-4 bg-bg-card p-5 shadow-lg ${style.border}`}
      style={{ borderLeftColor: kot.status === 'NEW' ? colors.status.new : undefined }}
    >
      <header className="mb-4 flex items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <span className="font-mono text-3xl font-bold text-brand-primary">#{kot.kotNumber}</span>
            {kot.priority > 0 ? (
              <span className="rounded-full bg-status-error/20 px-2 py-0.5 text-xs font-semibold text-status-error">
                PRIORITY
              </span>
            ) : null}
          </div>
          {token ? (
            <p className="font-mono text-base font-bold tracking-wider text-text-primary">
              Token {token}
            </p>
          ) : null}
          <p className="text-lg text-text-secondary">
            {tableLabel} · Order {kot.order.orderNumber}
          </p>
        </div>
        <div className="flex flex-col items-end gap-1">
          <span className={`rounded-md px-2 py-0.5 text-xs font-semibold ${style.badge}`}>
            {style.label}
          </span>
          <OrderTimer createdAt={kot.createdAt} />
        </div>
      </header>

      <ul className="mb-4 flex-1 space-y-2">
        {kot.items.map((item) => (
          <li
            key={item.id}
            className="flex items-center justify-between rounded-lg bg-bg-elevated/60 px-3 py-3 text-lg"
          >
            <span>
              <span className="font-semibold text-brand-primary">{item.quantity}×</span>{' '}
              {item.name}
              {item.notes ? (
                <span className="mt-0.5 block text-xs text-text-muted">{item.notes}</span>
              ) : null}
            </span>
            <span className={`text-xs font-medium ${statusStyles[item.status]?.badge ?? ''} rounded px-1.5 py-0.5`}>
              {item.status}
            </span>
          </li>
        ))}
      </ul>

      {kot.notes ? (
        <p className="mb-3 text-xs text-status-warning">Note: {kot.notes}</p>
      ) : null}

      {actionError ? (
        <p className="mb-2 text-xs text-status-error">{actionError}</p>
      ) : null}

      {next ? (
        <Button
          variant={next === 'READY' ? 'success' : next === 'PREPARING' ? 'warning' : 'primary'}
          size="lg"
          className="min-h-16 w-full text-lg font-bold"
          loading={updateMutation.isPending}
          onClick={bumpAllItems}
        >
          {next === 'PREPARING' ? 'Start cooking' : next === 'READY' ? 'Ready' : 'Served'}
        </Button>
      ) : null}
    </article>
  );
}
