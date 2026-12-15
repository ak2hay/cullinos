import type { HeldOrder } from '@/stores/heldOrders';
import { formatMoney } from '@/lib/format';
import { PauseCircle } from 'lucide-react';

interface HeldOrdersPanelProps {
  orders: HeldOrder[];
  onResume: (order: HeldOrder) => void;
  onDismiss: (id: string) => void;
  open: boolean;
  onToggle: () => void;
}

export function HeldOrdersPanel({
  orders,
  onResume,
  onDismiss,
  open,
  onToggle,
}: HeldOrdersPanelProps) {
  return (
    <>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="relative flex h-10 items-center gap-1.5 rounded-xl border border-line bg-bg-card px-3 text-sm font-medium shadow-sm transition hover:border-brand-primary/50"
      >
        <PauseCircle aria-hidden="true" className="h-4 w-4 text-text-muted" />
        <span className="hidden sm:inline">Held</span>
        {orders.length > 0 ? (
          <span className="rounded-full bg-brand-primary px-2 py-0.5 text-xs font-bold text-on-brand">
            {orders.length}
          </span>
        ) : null}
      </button>

      {open ? (
        <div className="absolute right-0 top-full z-30 mt-2 w-80 rounded-2xl border border-line bg-bg-card shadow-xl">
          <div className="border-b border-line-subtle px-4 py-3">
            <p className="font-semibold">Held orders</p>
          </div>
          {orders.length === 0 ? (
            <p className="px-4 py-6 text-sm text-text-muted">No held orders</p>
          ) : (
            <ul className="max-h-64 overflow-y-auto">
              {orders.map((order) => (
                <li
                  key={order.id}
                  className="flex items-center justify-between border-b border-line-subtle px-4 py-3 last:border-0"
                >
                  <div>
                    <p className="font-mono text-sm">{order.orderNumber}</p>
                    <p className="text-xs text-text-muted">
                      {order.lines.length} items · {formatMoney(order.subtotal)}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => onResume(order)}
                      className="rounded-lg bg-brand-primary px-3 py-1.5 text-xs font-semibold text-on-brand"
                    >
                      Resume
                    </button>
                    <button
                      type="button"
                      onClick={() => onDismiss(order.id)}
                      className="rounded-lg px-2 py-1.5 text-xs text-text-muted hover:text-status-error"
                    >
                      ✕
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
    </>
  );
}
