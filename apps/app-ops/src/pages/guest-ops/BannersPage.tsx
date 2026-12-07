import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { Button, Input } from '@cullinos/ui';
import { guestOpsApi, type GuestOpsBannerRow } from '@/lib/api';
import { ImageCropModal } from '@/components/ImageCropModal';
import {
  ALLOWED_IMAGE_ACCEPT,
  IMAGE_SLOT_HINTS,
  validateClientImageFile,
} from '@/lib/imageUpload';

type FormState = {
  title: string;
  subtitle: string;
  imageUrl: string;
  linkType: 'none' | 'outlet' | 'url';
  linkValue: string;
  sortOrder: string;
  startsAt: string;
  endsAt: string;
  isActive: boolean;
};

const EMPTY: FormState = {
  title: '',
  subtitle: '',
  imageUrl: '',
  linkType: 'none',
  linkValue: '',
  sortOrder: '0',
  startsAt: '',
  endsAt: '',
  isActive: true,
};

function toDatetimeLocal(iso?: string | null) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function payloadFromForm(form: FormState) {
  const linkPayload =
    form.linkType === 'outlet'
      ? { outletId: form.linkValue.trim() }
      : form.linkType === 'url'
        ? { url: form.linkValue.trim() }
        : {};
  return {
    title: form.title.trim(),
    subtitle: form.subtitle.trim() || null,
    imageUrl: form.imageUrl.trim() || null,
    linkType: form.linkType,
    linkPayload,
    sortOrder: Number(form.sortOrder) || 0,
    startsAt: form.startsAt || null,
    endsAt: form.endsAt || null,
    isActive: form.isActive,
  };
}

export function GuestOpsBannersPage() {
  const queryClient = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);
  const [scope, setScope] = useState<'all' | 'platform' | 'organization'>('all');
  const [form, setForm] = useState<FormState>(EMPTY);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [organizationId, setOrganizationId] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [cropFile, setCropFile] = useState<File | null>(null);

  const { data: banners = [], isLoading } = useQuery({
    queryKey: ['guest-ops', 'banners', scope],
    queryFn: () => guestOpsApi.listBanners(scope),
  });
  const orgsQuery = useQuery({
    queryKey: ['guest-ops', 'organizations'],
    queryFn: () => guestOpsApi.listOrganizations(),
  });

  const saveMutation = useMutation({
    mutationFn: async () => {
      const payload = {
        ...payloadFromForm(form),
        scope: organizationId ? 'organization' : 'platform',
        organizationId: organizationId || null,
      };
      if (!payload.title) throw new Error('Title is required');
      if (editingId) return guestOpsApi.updateBanner(editingId, payload);
      return guestOpsApi.createBanner(payload);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['guest-ops', 'banners'] });
      setForm(EMPTY);
      setOrganizationId('');
      setEditingId(null);
      setMessage(editingId ? 'Banner updated.' : organizationId ? 'Restaurant banner created.' : 'Platform banner created.');
      setError(null);
    },
    onError: (err: Error) => {
      setError(err.message);
      setMessage(null);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => guestOpsApi.deleteBanner(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['guest-ops', 'banners'] });
      setMessage('Banner deleted.');
      setError(null);
    },
    onError: (err: Error) => {
      setError(err.message);
      setMessage(null);
    },
  });

  const deactivateMutation = useMutation({
    mutationFn: (id: string) => guestOpsApi.updateBanner(id, { isActive: false }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['guest-ops', 'banners'] });
      setMessage('Banner deactivated.');
      setError(null);
    },
    onError: (err: Error) => {
      setError(err.message);
      setMessage(null);
    },
  });

  function startEdit(b: GuestOpsBannerRow) {
    const payload = (b.linkPayload ?? {}) as Record<string, unknown>;
    setEditingId(b.id);
    setOrganizationId(b.organizationId ?? '');
    setForm({
      title: b.title,
      subtitle: b.subtitle ?? '',
      imageUrl: b.imageUrl ?? '',
      linkType: b.linkType === 'outlet' || b.linkType === 'url' ? b.linkType : 'none',
      linkValue:
        b.linkType === 'outlet'
          ? String(payload.outletId ?? '')
          : b.linkType === 'url'
            ? String(payload.url ?? '')
            : '',
      sortOrder: String(b.sortOrder ?? 0),
      startsAt: toDatetimeLocal(b.startsAt),
      endsAt: toDatetimeLocal(b.endsAt),
      isActive: b.isActive,
    });
  }

  async function uploadBannerFile(file: File) {
    setUploading(true);
    setError(null);
    try {
      await validateClientImageFile(file, IMAGE_SLOT_HINTS.banner);
      const url = await guestOpsApi.uploadBannerImage(file);
      setForm((f) => ({ ...f, imageUrl: url }));
      setMessage('Image uploaded.');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  }

  async function onPickImage(file: File | null) {
    if (!file) return;
    setError(null);
    try {
      await validateClientImageFile(file, IMAGE_SLOT_HINTS.banner);
      setCropFile(file);
    } catch (err) {
      setError((err as Error).message);
      if (fileRef.current) fileRef.current.value = '';
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Banners</h1>
        <p className="mt-1 max-w-2xl text-text-secondary">
          Platform and organization carousel slides for the Cullinos App.
        </p>
      </div>

      {message ? (
        <div className="rounded-lg border border-status-success/30 bg-status-success/10 px-4 py-3 text-sm text-status-success">
          {message}
        </div>
      ) : null}
      {error ? (
        <div className="rounded-lg border border-status-error/30 bg-status-error/10 px-4 py-3 text-sm text-status-error">
          {error}
        </div>
      ) : null}

      <section className="rounded-xl border border-line-subtle bg-bg-card p-5">
        <h2 className="text-lg font-medium">{editingId ? 'Edit banner' : 'New platform banner'}</h2>
        <form
          className="mt-4 grid gap-3 sm:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            saveMutation.mutate();
          }}
        >
          <Input
            label="Title"
            value={form.title}
            onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
            required
          />
          <Input
            label="Subtitle"
            value={form.subtitle}
            onChange={(e) => setForm((f) => ({ ...f, subtitle: e.target.value }))}
          />
          <label className="block text-sm sm:col-span-2">
            <span className="mb-1 block text-text-secondary">Restaurant (optional)</span>
            <select
              className="w-full rounded-lg border border-line-subtle bg-bg-card px-3 py-2"
              value={organizationId}
              onChange={(e) => setOrganizationId(e.target.value)}
            >
              <option value="">All restaurants (platform)</option>
              {(orgsQuery.data ?? []).map((org) => (
                <option key={org.id} value={org.id}>
                  {org.name}
                </option>
              ))}
            </select>
          </label>
          <div className="sm:col-span-2 space-y-2">
            <input
              ref={fileRef}
              type="file"
              accept={ALLOWED_IMAGE_ACCEPT}
              className="hidden"
              onChange={(e) => {
                void onPickImage(e.target.files?.[0] ?? null);
                e.target.value = '';
              }}
            />
            <p className="text-xs text-text-muted">
              Crop to {IMAGE_SLOT_HINTS.banner.targetWidth}×{IMAGE_SLOT_HINTS.banner.targetHeight}px
              ({IMAGE_SLOT_HINTS.banner.ratioLabel}). PNG/JPG/WebP only.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="ghost"
                loading={uploading}
                onClick={() => fileRef.current?.click()}
              >
                Upload image
              </Button>
              {form.imageUrl ? (
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => setForm((f) => ({ ...f, imageUrl: '' }))}
                >
                  Remove
                </Button>
              ) : null}
            </div>
            {form.imageUrl ? (
              <img
                src={form.imageUrl}
                alt=""
                className="h-28 w-full max-w-md rounded-lg object-cover"
              />
            ) : null}
            <Input
              label="Or paste image URL"
              value={form.imageUrl}
              onChange={(e) => setForm((f) => ({ ...f, imageUrl: e.target.value }))}
            />
          </div>
          <label className="block text-sm">
            <span className="mb-1 block text-text-secondary">Link type</span>
            <select
              className="w-full rounded-lg border border-line bg-bg-primary px-3 py-2"
              value={form.linkType}
              onChange={(e) =>
                setForm((f) => ({
                  ...f,
                  linkType: e.target.value as FormState['linkType'],
                }))
              }
            >
              <option value="none">None</option>
              <option value="outlet">Outlet ID</option>
              <option value="url">External URL</option>
            </select>
          </label>
          {form.linkType !== 'none' ? (
            <Input
              label={form.linkType === 'outlet' ? 'Outlet ID' : 'URL'}
              value={form.linkValue}
              onChange={(e) => setForm((f) => ({ ...f, linkValue: e.target.value }))}
            />
          ) : (
            <div />
          )}
          <Input
            label="Sort order"
            type="number"
            value={form.sortOrder}
            onChange={(e) => setForm((f) => ({ ...f, sortOrder: e.target.value }))}
          />
          <label className="flex items-center gap-2 text-sm text-text-secondary">
            <input
              type="checkbox"
              checked={form.isActive}
              onChange={(e) => setForm((f) => ({ ...f, isActive: e.target.checked }))}
            />
            Active
          </label>
          <Input
            label="Starts at"
            type="datetime-local"
            value={form.startsAt}
            onChange={(e) => setForm((f) => ({ ...f, startsAt: e.target.value }))}
          />
          <Input
            label="Ends at"
            type="datetime-local"
            value={form.endsAt}
            onChange={(e) => setForm((f) => ({ ...f, endsAt: e.target.value }))}
          />
          <div className="flex flex-wrap gap-2 sm:col-span-2">
            <Button type="submit" disabled={saveMutation.isPending}>
              {editingId ? 'Save changes' : 'Create banner'}
            </Button>
            {editingId ? (
              <Button
                type="button"
                variant="ghost"
                onClick={() => {
                  setEditingId(null);
                  setForm(EMPTY);
                }}
              >
                Cancel
              </Button>
            ) : null}
          </div>
        </form>
      </section>

      <section className="rounded-xl border border-line-subtle bg-bg-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-medium">All banners</h2>
          <label className="block text-sm">
            <span className="sr-only">Scope filter</span>
            <select
              className="rounded-lg border border-line bg-bg-primary px-3 py-2 text-sm"
              value={scope}
              onChange={(e) => setScope(e.target.value as typeof scope)}
            >
              <option value="all">All scopes</option>
              <option value="platform">Platform only</option>
              <option value="organization">Organization only</option>
            </select>
          </label>
        </div>
        {isLoading ? (
          <p className="mt-3 text-sm text-text-muted">Loading…</p>
        ) : banners.length === 0 ? (
          <p className="mt-3 text-sm text-text-muted">No banners found.</p>
        ) : (
          <ul className="mt-4 space-y-3">
            {banners.map((b) => (
              <li
                key={b.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line-subtle p-3"
              >
                <div className="min-w-0">
                  <p className="font-medium">
                    {b.title}
                    {!b.isActive ? (
                      <span className="ml-2 text-xs text-status-warning">Inactive</span>
                    ) : null}
                    <span className="ml-2 text-xs text-text-muted">{b.scope}</span>
                  </p>
                  <p className="truncate text-sm text-text-secondary">
                    {b.organization?.name ? `${b.organization.name} · ` : ''}
                    {b.subtitle || 'No subtitle'} · sort {b.sortOrder}
                  </p>
                </div>
                <div className="flex gap-2">
                  <Button type="button" variant="ghost" onClick={() => startEdit(b)}>
                    Edit
                  </Button>
                  {b.isActive ? (
                    <Button type="button" variant="ghost" onClick={() => deactivateMutation.mutate(b.id)}>
                      Deactivate
                    </Button>
                  ) : null}
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => {
                      if (window.confirm('Delete this banner?')) deleteMutation.mutate(b.id);
                    }}
                  >
                    Delete
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
      {cropFile ? (
        <ImageCropModal
          file={cropFile}
          targetWidth={IMAGE_SLOT_HINTS.banner.targetWidth}
          targetHeight={IMAGE_SLOT_HINTS.banner.targetHeight}
          onCancel={() => {
            setCropFile(null);
            if (fileRef.current) fileRef.current.value = '';
          }}
          onCropped={(cropped) => {
            setCropFile(null);
            void uploadBannerFile(cropped);
          }}
        />
      ) : null}
    </div>
  );
}
