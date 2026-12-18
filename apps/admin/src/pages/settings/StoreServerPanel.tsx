import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Button, Input, useToast } from '@cullinos/ui';
import { outletsApi, storeServersApi, type StoreServerRow } from '@/lib/api';

const cardClass = 'space-y-4 rounded-xl border border-line-subtle bg-bg-card p-5';

function when(iso: string | null) {
  return iso ? new Date(iso).toLocaleString() : 'Never';
}

/**
 * Settings → Devices. In the cloud: register and revoke store servers. On a store server:
 * sync health and a Sync now button.
 */
export function StoreServerPanel() {
  const statusQuery = useQuery({ queryKey: ['edge-sync', 'status'], queryFn: storeServersApi.status, refetchInterval: 15_000 });
  if (statusQuery.isLoading) return null;
  if (statusQuery.isError) {
    return (
      <div className={cardClass}>
        <h2 className="font-semibold">Offline store server</h2>
        <p className="text-sm text-status-error">Could not load store server details.</p>
      </div>
    );
  }
  return statusQuery.data?.storeServer ? <LocalSyncStatus /> : <StoreServerRegistry />;
}

function LocalSyncStatus() {
  const toast = useToast();
  const queryClient = useQueryClient();
  const { data } = useQuery({ queryKey: ['edge-sync', 'status'], queryFn: storeServersApi.status, refetchInterval: 15_000 });
  const syncMutation = useMutation({
    mutationFn: storeServersApi.syncNow,
    onSuccess: (r) => toast.success(`Synced: ${r.pushed} sent, ${r.pulled} received`),
    onError: (err: Error) => toast.error(err.message || 'Sync failed. It will retry automatically.'),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['edge-sync', 'status'] }),
  });
  if (!data?.storeServer) return null;
  const offline = Boolean(data.lastError);

  return (
    <div className={cardClass}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-semibold">This is an offline store server</h2>
          <p className="mt-1 text-sm text-text-secondary">
            Cullinos keeps running here without internet and syncs with the cloud every 15 minutes.
          </p>
        </div>
        <Button type="button" variant="secondary" disabled={syncMutation.isPending || data.syncing} onClick={() => syncMutation.mutate()}>
          {syncMutation.isPending || data.syncing ? 'Syncing…' : 'Sync now'}
        </Button>
      </div>
      <dl className="grid gap-3 text-sm sm:grid-cols-3">
        <div>
          <dt className="text-text-muted">Cloud connection</dt>
          <dd className={offline ? 'text-status-warning' : 'text-status-success'}>{offline ? 'Offline' : 'Connected'}</dd>
        </div>
        <div>
          <dt className="text-text-muted">Last successful sync</dt>
          <dd>{when(data.lastSyncAt)}</dd>
        </div>
        <div>
          <dt className="text-text-muted">Changes waiting to send</dt>
          <dd>{data.pendingChanges}</dd>
        </div>
      </dl>
      {offline ? (
        <p role="status" className="rounded-lg bg-bg-elevated p-3 text-sm text-text-secondary">
          Last attempt failed: {data.lastError}. Billing keeps working; changes are sent once the connection is back.
        </p>
      ) : null}
      {data.conflicts.length ? (
        <div>
          <h3 className="text-sm font-medium">Recent sync conflicts</h3>
          <ul className="mt-2 divide-y divide-line-subtle text-sm">
            {data.conflicts.map((c) => (
              <li key={c.id} className="flex flex-wrap justify-between gap-2 py-2">
                <span>
                  {c.tableName} · <span className="font-mono text-xs">{c.rowId}</span>
                </span>
                <span className="text-text-secondary">
                  {c.winner} · {when(c.createdAt)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

function StoreServerRegistry() {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [name, setName] = useState('');
  const [outletIds, setOutletIds] = useState<string[]>([]);
  const [issued, setIssued] = useState<{ name: string; token: string } | null>(null);
  const serversQuery = useQuery({ queryKey: ['edge-sync', 'servers'], queryFn: storeServersApi.list });
  const outletsQuery = useQuery({ queryKey: ['outlets'], queryFn: outletsApi.list });
  const outletName = (id: string) => outletsQuery.data?.find((o) => o.id === id)?.name ?? id;

  const createMutation = useMutation({
    mutationFn: () => storeServersApi.create({ name: name.trim(), outletIds }),
    onSuccess: (server) => {
      setIssued({ name: server.name, token: server.token });
      setName('');
      setOutletIds([]);
      queryClient.invalidateQueries({ queryKey: ['edge-sync', 'servers'] });
    },
    onError: (err: Error) => toast.error(err.message || 'Could not add the store server.'),
  });
  const revokeMutation = useMutation({
    mutationFn: (id: string) => storeServersApi.revoke(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['edge-sync', 'servers'] });
      toast.success('Store server disconnected');
    },
    onError: (err: Error) => toast.error(err.message || 'Could not disconnect.'),
  });

  function revoke(server: StoreServerRow) {
    if (window.confirm(`Disconnect ${server.name}? It stops syncing, and its outlets go back to cloud billing.`)) {
      revokeMutation.mutate(server.id);
    }
  }

  return (
    <div className={cardClass}>
      <div>
        <h2 className="font-semibold">Offline store servers</h2>
        <p className="mt-1 text-sm text-text-secondary">
          A store server is a PC in your restaurant that keeps POS, KDS and the waiter app running without internet.
          While one is connected, it issues the bill numbers for its outlets.
        </p>
      </div>

      {issued ? (
        <div role="alert" className="space-y-2 rounded-lg border border-brand-primary p-4 text-sm">
          <p className="font-medium">Token for {issued.name}. Copy it now: it is shown only once.</p>
          <code className="block break-all rounded bg-bg-elevated p-2 font-mono text-xs">{issued.token}</code>
          <div className="flex gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => navigator.clipboard.writeText(issued.token).then(() => toast.success('Token copied'))}
            >
              Copy token
            </Button>
            <Button type="button" variant="ghost" onClick={() => setIssued(null)}>
              Done
            </Button>
          </div>
          <p className="text-text-secondary">Paste it into the store server installer on the restaurant PC.</p>
        </div>
      ) : null}

      {serversQuery.isError ? (
        <p className="text-sm text-status-error">Could not load store servers.</p>
      ) : (serversQuery.data ?? []).length === 0 ? (
        <p className="text-sm text-text-muted">No store servers yet.</p>
      ) : (
        <ul className="divide-y divide-line-subtle text-sm">
          {(serversQuery.data ?? []).map((s) => (
            <li key={s.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div>
                <p className="font-medium">{s.name}</p>
                <p className="text-text-secondary">
                  {s.outletIds.map(outletName).join(', ')} · Last sync {when(s.lastSyncAt)}
                </p>
              </div>
              {s.revokedAt ? (
                <span className="text-text-muted">Disconnected {when(s.revokedAt)}</span>
              ) : (
                <Button type="button" variant="ghost" disabled={revokeMutation.isPending} onClick={() => revoke(s)}>
                  Disconnect
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}

      <form
        className="space-y-3 border-t border-line-subtle pt-4"
        onSubmit={(e) => {
          e.preventDefault();
          createMutation.mutate();
        }}
      >
        <Input label="Store server name" required placeholder="Counter PC" value={name} onChange={(e) => setName(e.target.value)} />
        <fieldset className="space-y-1 text-sm">
          <legend className="text-text-secondary">Outlets it runs</legend>
          {(outletsQuery.data ?? []).map((o) => (
            <label key={o.id} className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={outletIds.includes(o.id)}
                onChange={(e) =>
                  setOutletIds((ids) => (e.target.checked ? [...ids, o.id] : ids.filter((x) => x !== o.id)))
                }
              />
              {o.name}
            </label>
          ))}
        </fieldset>
        <Button type="submit" disabled={createMutation.isPending || !name.trim() || outletIds.length === 0}>
          {createMutation.isPending ? 'Adding…' : 'Add store server'}
        </Button>
      </form>
    </div>
  );
}
