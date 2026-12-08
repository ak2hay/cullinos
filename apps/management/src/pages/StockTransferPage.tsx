import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { inventoryApi, outletsApi } from '@/lib/api';
import { useAuthStore } from '@/stores/auth';

export function StockTransferPage() {
  const queryClient = useQueryClient();
  const defaultOutletId = useAuthStore((s) => s.selectedOutletId);
  const brandId = useAuthStore((s) => s.selectedBrandId);

  const [fromOutletId, setFromOutletId] = useState(defaultOutletId ?? '');
  const [toOutletId, setToOutletId] = useState('');
  const [inventoryItemId, setInventoryItemId] = useState('');
  const [quantity, setQuantity] = useState('');
  const [notes, setNotes] = useState('');
  const [message, setMessage] = useState<string | null>(null);

  const { data: outlets = [] } = useQuery({
    queryKey: ['outlets', brandId],
    queryFn: () => outletsApi.list(brandId ?? undefined),
  });

  const { data: items = [], isError: itemsFailed } = useQuery({
    queryKey: ['inventory', 'items'],
    queryFn: inventoryApi.listItems,
    retry: false,
  });

  const transferMutation = useMutation({
    mutationFn: inventoryApi.transfer,
    onSuccess: () => {
      setMessage('Stock transfer submitted successfully.');
      setQuantity('');
      setNotes('');
      queryClient.invalidateQueries({ queryKey: ['inventory'] });
    },
    onError: (err: Error) => setMessage(err.message),
  });

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setMessage(null);
    if (!fromOutletId || !toOutletId || !inventoryItemId || !quantity) return;
    if (fromOutletId === toOutletId) {
      setMessage('Source and destination outlets must differ.');
      return;
    }
    transferMutation.mutate({
      fromOutletId,
      toOutletId,
      inventoryItemId,
      quantity: Number(quantity),
      notes: notes || undefined,
    });
  }

  return (
    <div className="mx-auto max-w-2xl space-y-8">
      <div>
        <h1 className="text-2xl font-semibold">Stock transfer</h1>
        <p className="mt-1 text-text-secondary">
          Move inventory between outlets in your network.
        </p>
      </div>

      {outlets.length < 2 && (
        <div className="rounded-xl border border-yellow-500/30 bg-yellow-500/10 px-4 py-3 text-sm text-yellow-400">
          <strong>At least 2 outlets are required</strong> for stock transfer.
          Create a second outlet in <strong>Admin → Settings → Outlets</strong>, then refresh this page.
        </div>
      )}

      {itemsFailed ? (
        <div className="rounded-xl border border-status-error/30 bg-status-error/10 px-4 py-3 text-sm text-status-error">
          Could not load inventory items. Check your connection and refresh.
        </div>
      ) : outlets.length >= 2 && items.length === 0 ? (
        <div className="rounded-xl border border-line bg-bg-card px-4 py-3 text-sm text-text-secondary">
          No inventory items found. Add items in <strong>Admin → Inventory</strong>, then refresh this page.
        </div>
      ) : null}

      <form onSubmit={handleSubmit} className="space-y-5 rounded-xl border border-line-subtle bg-bg-card p-6">
        <label className="block">
          <span className="text-sm text-text-secondary">From outlet</span>
          <select
            required
            value={fromOutletId}
            onChange={(e) => setFromOutletId(e.target.value)}
            className="mt-1 w-full rounded-lg border border-line bg-bg-elevated px-3 py-2.5 text-sm outline-none focus:border-brand-primary"
          >
            <option value="">Select outlet</option>
            {outlets.map((o) => (
              <option key={o.id} value={o.id}>{o.name}</option>
            ))}
          </select>
        </label>

        <label className="block">
          <span className="text-sm text-text-secondary">To outlet</span>
          <select
            required
            value={toOutletId}
            onChange={(e) => setToOutletId(e.target.value)}
            className="mt-1 w-full rounded-lg border border-line bg-bg-elevated px-3 py-2.5 text-sm outline-none focus:border-brand-primary"
          >
            <option value="">Select outlet</option>
            {outlets.map((o) => (
              <option key={o.id} value={o.id}>{o.name}</option>
            ))}
          </select>
        </label>

        <label className="block">
          <span className="text-sm text-text-secondary">Inventory item</span>
          <select
            required
            value={inventoryItemId}
            onChange={(e) => setInventoryItemId(e.target.value)}
            className="mt-1 w-full rounded-lg border border-line bg-bg-elevated px-3 py-2.5 text-sm outline-none focus:border-brand-primary"
          >
            <option value="">Select item</option>
            {items.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}{item.sku ? ` (${item.sku})` : ''}
              </option>
            ))}
          </select>
        </label>

        <label className="block">
          <span className="text-sm text-text-secondary">Quantity</span>
          <input
            type="number"
            required
            min="0.01"
            step="0.01"
            value={quantity}
            onChange={(e) => setQuantity(e.target.value)}
            className="mt-1 w-full rounded-lg border border-line bg-bg-elevated px-3 py-2.5 text-sm outline-none focus:border-brand-primary"
          />
        </label>

        <label className="block">
          <span className="text-sm text-text-secondary">Notes (optional)</span>
          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={3}
            className="mt-1 w-full rounded-lg border border-line bg-bg-elevated px-3 py-2.5 text-sm outline-none focus:border-brand-primary"
          />
        </label>

        {message ? (
          <p className="rounded-lg border border-line bg-bg-elevated px-3 py-2 text-sm">{message}</p>
        ) : null}

        <button
          type="submit"
          disabled={transferMutation.isPending}
          className="rounded-lg bg-brand-primary px-4 py-2.5 text-sm font-medium text-on-brand hover:bg-brand-primary-dark disabled:opacity-60"
        >
          {transferMutation.isPending ? 'Submitting…' : 'Submit transfer'}
        </button>
      </form>
    </div>
  );
}
