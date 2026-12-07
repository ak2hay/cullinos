import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { OrderStatus } from '@cullinos/shared';
import { Button } from '@cullinos/ui';
import { ordersApi, type Order } from '@/lib/api';

export const STATUS_ACTIONS: OrderStatus[] = [
  'CONFIRMED',
  'PREPARING',
  'READY',
  'SERVED',
  'COMPLETED',
  'CANCELLED',
];

/** Bulk status change: one PATCH /orders/:id/status per order, so the server's per-order
 *  transition, payment and permission rules apply unchanged. Failed orders stay selected. */
export function BulkStatusBar({
  orders,
  onDone,
}: {
  orders: Order[];
  /** Called with the ids that failed; the caller keeps only those selected. */
  onDone: (failedIds: string[]) => void;
}) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [errors, setErrors] = useState<string[]>([]);

  const mutation = useMutation({
    mutationFn: async (status: OrderStatus) => {
      const results = await Promise.allSettled(
        orders.map((o) => ordersApi.updateStatus(o.id, status)),
      );
      return results.flatMap((r, i) =>
        r.status === 'rejected'
          ? [
              {
                order: orders[i],
                message: r.reason instanceof Error ? r.reason.message : String(r.reason),
              },
            ]
          : [],
      );
    },
    onSuccess: (failed) => {
      setErrors(failed.map((f) => `#${f.order.orderNumber}: ${f.message}`));
      onDone(failed.map((f) => f.order.id));
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['orders'] }),
  });

  if (orders.length === 0 && errors.length === 0) return null;

  return (
    <div className="space-y-2 rounded-xl border border-brand-primary/30 bg-brand-primary/5 px-3 py-2.5">
      {orders.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className="mr-1 text-sm font-medium text-text-primary">
            {t('orders.bulk.selected', { count: orders.length })}
          </span>
          {STATUS_ACTIONS.map((status) => (
            <Button
              key={status}
              type="button"
              variant="secondary"
              className="h-8 px-3 text-xs"
              disabled={mutation.isPending}
              onClick={() => {
                if (
                  status === 'CANCELLED' &&
                  !window.confirm(t('orders.bulk.confirmCancel', { count: orders.length }))
                ) {
                  return;
                }
                mutation.mutate(status);
              }}
            >
              {t(`orderStatus.${status}`, { defaultValue: status })}
            </Button>
          ))}
          <button
            type="button"
            className="ml-auto text-xs text-text-muted hover:text-text-primary"
            disabled={mutation.isPending}
            onClick={() => {
              setErrors([]);
              onDone([]);
            }}
          >
            {t('orders.bulk.clear')}
          </button>
        </div>
      ) : null}
      {errors.length > 0 ? (
        <div className="text-xs text-status-error" role="alert">
          <p className="font-medium">{t('orders.bulk.failed', { count: errors.length })}</p>
          <ul className="mt-1 space-y-0.5">
            {errors.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
