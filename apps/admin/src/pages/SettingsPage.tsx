import { useIsMutating, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router-dom';
import {
  BUSINESS_TYPE_LABELS,
  BUSINESS_TYPE_PARENT_LABELS,
  BUSINESS_TYPES,
  FEATURES,
  RESTAURANT_SIZES,
  getBusinessTypeParent,
  getBusinessTypeRules,
  isNavFeatureVisible,
  outletUsesTables,
  type BusinessType,
  type RestaurantSize,
} from '@cullinos/shared';
import { Button, Input, PageShell, PhoneField, TabPanel, Tabs } from '@cullinos/ui';
import { useAuthStore } from '@/stores/auth';
import {
  organizationsApi,
  outletsApi,
  settingsApi,
  type Outlet,
} from '@/lib/api';
import {
  SUPPORTED_LANGUAGES,
  applyLanguage,
  hasPersonalLanguage,
  isLanguageCode,
  type LanguageCode,
} from '@/i18n';
import { PaymentsSettingsPanel } from './settings/PaymentsSettingsPanel';
import { PosSettingsPanel } from './settings/PosSettingsPanel';
import { TableSystemCard } from './settings/TableSystemCard';
import { DevicesSettingsPanel, PrintProfilesSettingsPanel, TaxGroupsSettingsPanel } from './settings/TaxAndDevicesPanels';
import { StoreServerPanel } from './settings/StoreServerPanel';

const SETTINGS_TAB_IDS = ['general', 'pos', 'tax', 'devices', 'payments'] as const;

type SettingsTab = (typeof SETTINGS_TAB_IDS)[number];

function parseSettingsTab(value: string | null): SettingsTab {
  return SETTINGS_TAB_IDS.some((id) => id === value) ? (value as SettingsTab) : 'general';
}

function parseRestaurantSize(value: string | null | undefined): RestaurantSize | null {
  if (!value) return null;
  return (RESTAURANT_SIZES as readonly string[]).includes(value)
    ? (value as RestaurantSize)
    : null;
}

const ORDER_OPTIONS = [
  { id: 'dine_in', label: 'Dine-in', hint: 'Customers sit at tables' },
  { id: 'takeaway', label: 'Takeaway / pickup', hint: 'Orders packed to go' },
  { id: 'delivery', label: 'Home delivery', hint: 'Sent to the customer address' },
  { id: 'qr', label: 'QR ordering', hint: 'Scan a table code to order' },
] as const;

type OrderOptionId = (typeof ORDER_OPTIONS)[number]['id'];

const EMPTY_OUTLET_EDIT = { name: '', address: '', city: '', phone: '', gstin: '' };

function outletDetailParts(source: {
  address?: string | null;
  city?: string | null;
  phone?: string | null;
  gstin?: string | null;
}): string[] {
  return [
    source.address,
    source.city,
    source.phone,
    source.gstin ? `GSTIN ${source.gstin}` : null,
  ].filter((part): part is string => Boolean(part && part.trim()));
}

export function SettingsPage() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = parseSettingsTab(searchParams.get('tab'));
  const [dirty, setDirty] = useState(false);
  // Instant-save controls (meta.autosave) must not clear edits pending in another section.
  const mutating = useIsMutating({ predicate: (m) => !m.options.meta?.autosave });
  const wasMutating = useRef(false);
  const pendingDirtyClear = useRef(false);
  useEffect(() => {
    // shortcut: any finished save clears the flag, even if another section still has edits; track per section if QA flags it.
    if (wasMutating.current && mutating === 0) pendingDirtyClear.current = true;
    wasMutating.current = mutating > 0;
  }, [mutating]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    // BrowserRouter has no useBlocker, so intercept link clicks before React Router's delegated handler sees them.
    const guardLinks = (e: MouseEvent) => {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const link = (e.target as Element | null)?.closest?.('a[href]');
      if (!link || link.getAttribute('target') === '_blank') return;
      if (window.confirm(t('settings.unsavedConfirm'))) {
        setDirty(false);
        return;
      }
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener('beforeunload', warn);
    document.addEventListener('click', guardLinks, true);
    return () => {
      window.removeEventListener('beforeunload', warn);
      document.removeEventListener('click', guardLinks, true);
    };
  }, [dirty, t]);
  const setActiveTab = (tab: SettingsTab) => {
    if (tab === activeTab) return;
    if (dirty && !window.confirm(t('settings.unsavedConfirm'))) return;
    setDirty(false);
    const next = new URLSearchParams(searchParams);
    if (tab === 'general') next.delete('tab');
    else next.set('tab', tab);
    setSearchParams(next, { replace: true });
  };
  const [outletForm, setOutletForm] = useState({ name: '', city: '', phone: '', gstin: '' });
  const [outletNotice, setOutletNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [form, setForm] = useState({
    name: '',
    phone: '',
    email: '',
    address: '',
    city: '',
    gstin: '',
  });
  const [orderTypes, setOrderTypes] = useState<Record<OrderOptionId, boolean>>({
    dine_in: true,
    takeaway: true,
    delivery: false,
    qr: false,
  });
  const [preOrdersEnabled, setPreOrdersEnabled] = useState(true);
  const [enablePayAtCounter, setEnablePayAtCounter] = useState(false);
  const [enablePayToWaiter, setEnablePayToWaiter] = useState(false);
  const [whatsappReceiptsEnabled, setWhatsappReceiptsEnabled] = useState(false);
  const [servesAlcoholEnabled, setServesAlcoholEnabled] = useState(false);

  const selectedOutletId = useAuthStore((s) => s.selectedOutletId);
  const [tableOutletId, setTableOutletId] = useState<string | null>(null);
  const outletsQuery = useQuery({ queryKey: ['outlets'], queryFn: outletsApi.list });
  const orgQuery = useQuery({ queryKey: ['organizations', 'current'], queryFn: organizationsApi.current });
  const settingsQuery = useQuery({ queryKey: ['settings'], queryFn: settingsApi.get });
  useEffect(() => {
    if (!pendingDirtyClear.current || settingsQuery.isFetching) return;
    pendingDirtyClear.current = false;
    setDirty(false);
  }, [settingsQuery.isFetching, mutating]);

  const createOutletMutation = useMutation({
    mutationFn: () => outletsApi.create({
      name: outletForm.name,
      city: outletForm.city || undefined,
      phone: outletForm.phone || undefined,
      gstin: outletForm.gstin || undefined,
    }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['outlets'] });
      setOutletForm({ name: '', city: '', phone: '', gstin: '' });
      setOutletNotice({ type: 'success', text: 'Outlet created successfully!' });
      setTimeout(() => setOutletNotice(null), 5000);
    },
    onError: (err: Error) => {
      setOutletNotice({ type: 'error', text: err.message ?? 'Failed to create outlet.' });
      setTimeout(() => setOutletNotice(null), 5000);
    },
  });

  const [editingOutletId, setEditingOutletId] = useState<string | null>(null);
  const [outletEdit, setOutletEdit] = useState(EMPTY_OUTLET_EDIT);

  function startEditOutlet(outlet: Outlet) {
    setEditingOutletId(outlet.id);
    setOutletEdit({
      name: outlet.name,
      address: outlet.address ?? '',
      city: outlet.city ?? '',
      phone: outlet.phone ?? '',
      gstin: outlet.gstin ?? '',
    });
  }

  const updateOutletMutation = useMutation({
    mutationFn: (outletId: string) =>
      outletsApi.update(outletId, {
        name: outletEdit.name.trim(),
        address: outletEdit.address.trim(),
        city: outletEdit.city.trim(),
        phone: outletEdit.phone.trim(),
        gstin: outletEdit.gstin.trim() || null,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['outlets'] });
      setEditingOutletId(null);
      setOutletNotice({ type: 'success', text: 'Outlet details saved.' });
      setTimeout(() => setOutletNotice(null), 5000);
    },
  });

  const rawOrgLanguage = orgQuery.data?.language;
  const orgLanguage: LanguageCode = isLanguageCode(rawOrgLanguage) ? rawOrgLanguage : 'en';
  const languageMutation = useMutation({
    meta: { autosave: true },
    mutationFn: (language: LanguageCode) => settingsApi.update({ language }),
    onSuccess: (_data, language) => {
      queryClient.invalidateQueries({ queryKey: ['settings'] });
      queryClient.invalidateQueries({ queryKey: ['organizations', 'current'] });
      if (!hasPersonalLanguage()) void applyLanguage(language);
    },
  });

  useEffect(() => {
    const org = orgQuery.data;
    if (!org) return;
    setForm({
      name: org.name ?? '',
      phone: org.phone ?? '',
      email: org.email ?? '',
      address: org.address ?? '',
      city: org.city ?? '',
      gstin: org.gstin ?? '',
    });
  }, [orgQuery.data]);

  useEffect(() => {
    if (dirty) return;
    const settings = settingsQuery.data?.settings;
    if (!settings) return;
    const raw = settings.enabledOrderTypes;
    if (Array.isArray(raw)) {
      const enabled = new Set(raw.filter((value): value is string => typeof value === 'string'));
      setOrderTypes({
        dine_in: enabled.has('dine_in'),
        takeaway: enabled.has('takeaway'),
        delivery: enabled.has('delivery'),
        qr: enabled.has('qr'),
      });
    }
    if (typeof settings.preOrdersEnabled === 'boolean') {
      setPreOrdersEnabled(settings.preOrdersEnabled);
    }
    if (typeof settings.enablePayAtCounter === 'boolean') {
      setEnablePayAtCounter(settings.enablePayAtCounter);
    }
    if (typeof settings.enablePayToWaiter === 'boolean') {
      setEnablePayToWaiter(settings.enablePayToWaiter);
    }
    if (typeof settings.whatsappReceiptsEnabled === 'boolean') {
      setWhatsappReceiptsEnabled(settings.whatsappReceiptsEnabled);
    }
    setServesAlcoholEnabled(settings.servesAlcohol === true);
  }, [settingsQuery.data, dirty]);

  const saveMutation = useMutation({
    mutationFn: async () => {
      await organizationsApi.updateCurrent({
        name: form.name,
        phone: form.phone || null,
        email: form.email || null,
        address: form.address || null,
        city: form.city || null,
        gstin: form.gstin || null,
      });
      const allowed = businessRules.allowedOrderTypes as readonly string[];
      const saved = settingsQuery.data?.settings?.enabledOrderTypes;
      // Keep channels this form does not show (online, banquet, room service).
      const hiddenSaved = Array.isArray(saved)
        ? saved.filter(
            (v): v is string =>
              typeof v === 'string' &&
              allowed.includes(v) &&
              !ORDER_OPTIONS.some((option) => option.id === v),
          )
        : [];
      const enabledOrderTypes = [
        ...visibleOrderOptions.filter((option) => orderTypes[option.id]).map((option) => option.id),
        ...hiddenSaved,
      ];
      await settingsApi.update({
        enabledOrderTypes,
        preOrdersEnabled,
        enablePayAtCounter,
        enablePayToWaiter,
        whatsappReceiptsEnabled,
        ...(businessRules.alcoholToggle ? { servesAlcohol: servesAlcoholEnabled } : {}),
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['settings'] });
      queryClient.invalidateQueries({ queryKey: ['organizations', 'current'] });
    },
  });

  const rawType = orgQuery.data?.businessType;
  const businessType =
    rawType && (BUSINESS_TYPES as readonly string[]).includes(rawType)
      ? (rawType as BusinessType)
      : null;
  const restaurantSize = parseRestaurantSize(orgQuery.data?.restaurantSize);
  const parent = businessType ? getBusinessTypeParent(businessType) : null;
  const showPreOrders = isNavFeatureVisible(businessType, FEATURES.PRE_ORDERS, restaurantSize);
  const businessRules = getBusinessTypeRules(businessType);
  const tableOutlet =
    outletsQuery.data?.find((outlet) => outlet.id === (tableOutletId ?? selectedOutletId)) ??
    outletsQuery.data?.[0];
  const tableOutletUsesTables = outletUsesTables(businessType, tableOutlet ?? null);
  const visibleOrderOptions = ORDER_OPTIONS.filter((option) =>
    (businessRules.allowedOrderTypes as readonly string[]).includes(option.id),
  ).map((option) =>
    option.id === 'qr' && !tableOutletUsesTables
      ? { ...option, hint: 'Customers scan your outlet code to order' }
      : option.id === 'dine_in' && !tableOutletUsesTables
        ? { ...option, label: 'Eat in', hint: 'Customers eat at your counter or seating area' }
        : option,
  );

  return (
    <div data-ai-guide="profile-settings">
    <PageShell
      className="mx-auto max-w-3xl"
      title={t('settings.title')}
      description={t('settings.description')}
    >
      <Tabs
        items={SETTINGS_TAB_IDS.map((id) => ({ id, label: t(`settings.tabs.${id}`) }))}
        value={activeTab}
        onChange={setActiveTab}
      />

      <div
        onChange={(e) => {
          if (!(e.target as HTMLElement).closest('[data-autosave]')) setDirty(true);
        }}
      >
      <TabPanel active={activeTab === 'general'} className="space-y-6">
      {orgQuery.error || settingsQuery.error ? (
        <div className="rounded-xl border border-status-error/30 bg-status-error/10 px-4 py-3 text-sm text-status-error">
          {t('settings.loadFailed')}
        </div>
      ) : null}

      {saveMutation.isSuccess ? (
        <div className="rounded-xl border border-status-success/30 bg-status-success/10 px-4 py-3 text-sm text-status-success">
          {t('settings.saved')}
        </div>
      ) : null}

      {saveMutation.isError ? (
        <div className="rounded-xl border border-status-error/30 bg-status-error/10 px-4 py-3 text-sm text-status-error">
          {saveMutation.error instanceof Error ? saveMutation.error.message : t('settings.saveFailed')}
        </div>
      ) : null}

      <div className="space-y-4 rounded-xl border border-line-subtle bg-bg-card p-5">
        <div>
          <h2 className="font-semibold">{t('settings.restaurantDetails')}</h2>
          <p className="mt-1 text-sm text-text-secondary">{t('settings.restaurantDetailsHint')}</p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Input
            label={t('settings.restaurantName')}
            value={form.name}
            onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
          />
          <PhoneField
            label={t('common.phone')}
            value={form.phone}
            onChange={(phone) => setForm((f) => ({ ...f, phone }))}
          />
          <Input
            label={t('common.email')}
            type="email"
            value={form.email}
            onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
          />
          <Input
            label={t('common.gstin')}
            value={form.gstin}
            onChange={(e) => setForm((f) => ({ ...f, gstin: e.target.value }))}
          />
          <Input
            label={t('common.city')}
            value={form.city}
            onChange={(e) => setForm((f) => ({ ...f, city: e.target.value }))}
          />
          <Input
            label={t('common.address')}
            value={form.address}
            onChange={(e) => setForm((f) => ({ ...f, address: e.target.value }))}
          />
        </div>
      </div>

      <div className="space-y-3 rounded-xl border border-line-subtle bg-bg-card p-5">
        <div>
          <h2 className="font-semibold">{t('settings.languageTitle')}</h2>
          <p className="mt-1 text-sm text-text-secondary">{t('settings.languageHint')}</p>
        </div>
        <select
          data-autosave
          value={orgLanguage}
          disabled={languageMutation.isPending || !orgQuery.data}
          onChange={(e) => {
            if (isLanguageCode(e.target.value)) languageMutation.mutate(e.target.value);
          }}
          aria-label={t('settings.languageTitle')}
          className="h-11 w-full max-w-xs rounded-lg border border-line bg-bg-elevated px-3 text-sm outline-none focus:border-brand-primary disabled:opacity-60"
        >
          {SUPPORTED_LANGUAGES.map((lang) => (
            <option key={lang.code} value={lang.code}>
              {lang.label}
            </option>
          ))}
        </select>
        {languageMutation.isSuccess ? (
          <p className="text-sm text-status-success">{t('settings.languageSaved')}</p>
        ) : null}
        {languageMutation.isError ? (
          <p className="text-sm text-status-error">
            {languageMutation.error instanceof Error
              ? languageMutation.error.message
              : t('settings.saveFailed')}
          </p>
        ) : null}
      </div>

      <div data-autosave>
        <TableSystemCard
          outlets={outletsQuery.data ?? []}
          outlet={tableOutlet}
          onSelectOutlet={setTableOutletId}
          businessType={businessType}
          enabledModules={orgQuery.data?.enabledModules}
          orgSlug={orgQuery.data?.slug}
        />
      </div>

      <div className="space-y-3 rounded-xl border border-line-subtle bg-bg-card p-5">
        <div>
          <h2 className="font-semibold">{t('settings.howCustomersOrder')}</h2>
          <p className="mt-1 text-sm text-text-secondary">{t('settings.howCustomersOrderHint')}</p>
        </div>
        <div className="space-y-2">
          {visibleOrderOptions.map((option) => (
            <label
              key={option.id}
              className="flex cursor-pointer items-start gap-3 rounded-lg border border-line-subtle bg-bg-elevated px-3 py-3"
            >
              <input
                type="checkbox"
                className="mt-1 h-4 w-4 accent-brand-primary"
                checked={orderTypes[option.id]}
                onChange={(e) =>
                  setOrderTypes((current) => ({ ...current, [option.id]: e.target.checked }))
                }
              />
              <span>
                <span className="block text-sm font-medium">{option.label}</span>
                <span className="block text-xs text-text-muted">{option.hint}</span>
              </span>
            </label>
          ))}
        </div>
      </div>

      {businessRules.alcoholToggle || businessRules.alcoholAlwaysOn ? (
        <div className="space-y-3 rounded-xl border border-line-subtle bg-bg-card p-5">
          <div>
            <h2 className="font-semibold">Alcohol & bar menu</h2>
            <p className="mt-1 text-sm text-text-secondary">
              Shows the bar catalog (beer, spirits, wine, cocktails) when you add menu items. Requires a
              valid liquor licence for your outlet.
            </p>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-text-muted">
              <li>
                Adds a <span className="font-medium text-text-secondary">Bar</span> station at every
                outlet. Drink orders print as a separate bar ticket (KOT).
              </li>
              <li>
                Customers can order drinks from the app or table QR for dine-in only, after confirming
                they are of legal drinking age. Delivery and takeaway orders cannot include drinks.
              </li>
              <li>
                Alcohol is not covered by GST. Create a{' '}
                <span className="font-medium text-text-secondary">State Excise (alcohol)</span> tax group
                under Tax settings and assign it to your drinks.
              </li>
            </ul>
          </div>
          {businessRules.alcoholAlwaysOn ? (
            <p className="rounded-lg border border-line-subtle bg-bg-elevated px-3 py-3 text-sm text-text-secondary">
              Always on for bars and pubs.
            </p>
          ) : (
            <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-line-subtle bg-bg-elevated px-3 py-3">
              <input
                type="checkbox"
                className="mt-1 h-4 w-4 accent-brand-primary"
                checked={servesAlcoholEnabled}
                onChange={(e) => setServesAlcoholEnabled(e.target.checked)}
              />
              <span>
                <span className="block text-sm font-medium">Serves alcohol</span>
                <span className="block text-xs text-text-muted">
                  Turn on if this business has a bar section. You can turn it off later; existing
                  drinks are hidden from customers and cannot be ordered.
                </span>
              </span>
            </label>
          )}
        </div>
      ) : null}

      <div className="space-y-3 rounded-xl border border-line-subtle bg-bg-card p-5">
        <div>
          <h2 className="font-semibold">{t('settings.guestPaymentOptions')}</h2>
          <p className="mt-1 text-sm text-text-secondary">{t('settings.guestPaymentOptionsHint')}</p>
        </div>
        <div className="space-y-2">
          <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-line-subtle bg-bg-elevated px-3 py-3">
            <input
              type="checkbox"
              className="mt-1 h-4 w-4 accent-brand-primary"
              checked={enablePayAtCounter}
              onChange={(e) => setEnablePayAtCounter(e.target.checked)}
            />
            <span>
              <span className="block text-sm font-medium">{t('settings.enablePayAtCounter')}</span>
              <span className="block text-xs text-text-muted">
                {t('settings.enablePayAtCounterHint')}
              </span>
            </span>
          </label>
          <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-line-subtle bg-bg-elevated px-3 py-3">
            <input
              type="checkbox"
              className="mt-1 h-4 w-4 accent-brand-primary"
              checked={enablePayToWaiter}
              onChange={(e) => setEnablePayToWaiter(e.target.checked)}
            />
            <span>
              <span className="block text-sm font-medium">{t('settings.enablePayToWaiter')}</span>
              <span className="block text-xs text-text-muted">
                {t('settings.enablePayToWaiterHint')}
              </span>
            </span>
          </label>
        </div>
      </div>

      <div className="space-y-3 rounded-xl border border-line-subtle bg-bg-card p-5">
        <div>
          <h2 className="font-semibold">{t('settings.whatsappReceipts')}</h2>
          <p className="mt-1 text-sm text-text-secondary">{t('settings.whatsappReceiptsHint')}</p>
        </div>
        <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-line-subtle bg-bg-elevated px-3 py-3">
          <input
            type="checkbox"
            className="mt-1 h-4 w-4 accent-brand-primary"
            checked={whatsappReceiptsEnabled}
            onChange={(e) => setWhatsappReceiptsEnabled(e.target.checked)}
          />
          <span>
            <span className="block text-sm font-medium">{t('settings.enableWhatsappReceipts')}</span>
            <span className="block text-xs text-text-muted">
              {t('settings.enableWhatsappReceiptsHint')}
            </span>
          </span>
        </label>
      </div>

      {showPreOrders ? (
        <div className="space-y-3 rounded-xl border border-line-subtle bg-bg-card p-5">
          <div>
            <h2 className="font-semibold">{t('settings.preOrders')}</h2>
            <p className="mt-1 text-sm text-text-secondary">
              Allow customers and staff to schedule a pickup time when placing orders.
            </p>
          </div>
          <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-line-subtle bg-bg-elevated px-3 py-3">
            <input
              type="checkbox"
              className="mt-1 h-4 w-4 accent-brand-primary"
              checked={preOrdersEnabled}
              onChange={(e) => setPreOrdersEnabled(e.target.checked)}
            />
            <span>
              <span className="block text-sm font-medium">Enable pre-orders & scheduling</span>
              <span className="block text-xs text-text-muted">
                When on, scheduled orders appear with a badge on the Orders page.
              </span>
            </span>
          </label>
        </div>
      ) : null}

      <div className="space-y-2 rounded-xl border border-line-subtle bg-bg-card p-5">
        <h2 className="font-semibold">{t('settings.businessCategory')}</h2>
        <p className="text-sm text-text-secondary">
          {businessType && parent ? (
            <>
              {BUSINESS_TYPE_PARENT_LABELS[parent]}
              {parent === 'qsr' ? ` · ${BUSINESS_TYPE_LABELS[businessType]}` : null}
            </>
          ) : (
            'Not set yet.'
          )}
        </p>
        <p className="text-xs text-text-muted">
          This controls which screens you see (tables, kitchen, pickup queue, and so on).
        </p>
        <Link
          to="/onboarding"
          className="inline-flex h-11 items-center rounded-lg bg-bg-elevated px-4 text-sm font-medium text-text-primary hover:bg-hover"
        >
          {t('settings.openSetup')}
        </Link>
      </div>

      <div className="space-y-4 rounded-xl border border-line-subtle bg-bg-card p-5">
        <div>
          <h2 className="font-semibold">{t('settings.locations')}</h2>
          <p className="mt-1 text-sm text-text-secondary">{t('settings.locationsHint')}</p>
        </div>
        <ul className="divide-y divide-line-subtle">
          {(outletsQuery.data ?? []).map((outlet) => {
            const own = outletDetailParts(outlet);
            const inherited = own.length === 0 ? outletDetailParts(orgQuery.data ?? {}) : [];
            const editing = editingOutletId === outlet.id;
            return (
              <li key={outlet.id} className="space-y-3 py-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="break-words font-medium">{outlet.name}</p>
                    {own.length > 0 ? (
                      <p className="break-words text-xs text-text-muted">{own.join(' · ')}</p>
                    ) : inherited.length > 0 ? (
                      <p className="break-words text-xs text-text-muted">
                        {t('settings.usingRestaurantDetails', { details: inherited.join(' · ') })}
                      </p>
                    ) : (
                      <button
                        type="button"
                        className="text-xs font-medium text-brand-primary hover:underline"
                        onClick={() => startEditOutlet(outlet)}
                      >
                        {t('settings.addOutletDetails')}
                      </button>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <span className={`rounded-full px-2 py-0.5 text-xs ${outlet.isActive ? 'bg-green-500/15 text-green-400' : 'bg-red-500/15 text-red-400'}`}>
                      {outlet.isActive ? t('settings.active') : t('settings.inactive')}
                    </span>
                    {!editing ? (
                      <Button type="button" variant="secondary" onClick={() => startEditOutlet(outlet)}>
                        {t('common.edit')}
                      </Button>
                    ) : null}
                  </div>
                </div>
                {editing ? (
                  <div className="space-y-3 rounded-lg border border-line-subtle bg-bg-elevated p-3">
                    <div className="grid gap-3 sm:grid-cols-2">
                      <Input
                        label={t('settings.locationName')}
                        value={outletEdit.name}
                        onChange={(e) => setOutletEdit((f) => ({ ...f, name: e.target.value }))}
                      />
                      <Input
                        label={t('common.city')}
                        value={outletEdit.city}
                        onChange={(e) => setOutletEdit((f) => ({ ...f, city: e.target.value }))}
                      />
                      <Input
                        label={t('common.address')}
                        value={outletEdit.address}
                        onChange={(e) => setOutletEdit((f) => ({ ...f, address: e.target.value }))}
                      />
                      <PhoneField
                        label={t('common.phone')}
                        value={outletEdit.phone}
                        onChange={(phone) => setOutletEdit((f) => ({ ...f, phone }))}
                      />
                      <Input
                        label={t('common.gstin')}
                        value={outletEdit.gstin}
                        onChange={(e) => setOutletEdit((f) => ({ ...f, gstin: e.target.value }))}
                      />
                    </div>
                    {updateOutletMutation.isError ? (
                      <p className="text-sm text-status-error">
                        {updateOutletMutation.error instanceof Error
                          ? updateOutletMutation.error.message
                          : 'Could not save outlet.'}
                      </p>
                    ) : null}
                    <div className="flex gap-2">
                      <Button
                        type="button"
                        disabled={outletEdit.name.trim().length < 2}
                        loading={updateOutletMutation.isPending}
                        onClick={() => updateOutletMutation.mutate(outlet.id)}
                      >
                        {t('settings.saveOutlet')}
                      </Button>
                      <Button type="button" variant="secondary" onClick={() => setEditingOutletId(null)}>
                        {t('common.cancel')}
                      </Button>
                    </div>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>

        <div>
          <h3 className="mb-3 text-sm font-medium">{t('settings.addLocation')}</h3>
          {outletNotice && (
            <div className={`mb-3 rounded-lg px-3 py-2 text-sm ${outletNotice.type === 'success' ? 'bg-green-500/15 text-green-400' : 'bg-red-500/15 text-red-400'}`}>
              {outletNotice.text}
            </div>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              label={`${t('settings.locationName')} *`}
              placeholder="Bandra Outlet"
              value={outletForm.name}
              onChange={(e) => setOutletForm((f) => ({ ...f, name: e.target.value }))}
            />
            <Input
              label={t('common.city')}
              placeholder="Mumbai"
              value={outletForm.city}
              onChange={(e) => setOutletForm((f) => ({ ...f, city: e.target.value }))}
            />
            <PhoneField
              label={t('common.phone')}
              placeholder="+91 9900000000"
              value={outletForm.phone}
              onChange={(phone) => setOutletForm((f) => ({ ...f, phone }))}
            />
            <Input
              label={t('common.gstin')}
              placeholder="27AAAAA0000A1Z5"
              value={outletForm.gstin}
              onChange={(e) => setOutletForm((f) => ({ ...f, gstin: e.target.value }))}
            />
          </div>
          <div className="mt-3">
            <Button
              onClick={() => createOutletMutation.mutate()}
              disabled={!outletForm.name}
              loading={createOutletMutation.isPending}
            >
              {t('settings.addLocationButton')}
            </Button>
          </div>
        </div>
      </div>

      <div className="sticky bottom-0 z-10 flex items-center justify-end gap-3 border-t border-line-subtle bg-bg-card/95 py-3 backdrop-blur">
        {dirty ? <span className="text-sm text-status-warning">{t('settings.unsavedChanges')}</span> : null}
        <Button
          onClick={() => saveMutation.mutate()}
          disabled={!form.name.trim()}
          loading={saveMutation.isPending}
        >
          {t('settings.saveSettings')}
        </Button>
      </div>
      </TabPanel>

      <TabPanel active={activeTab === 'pos'}>
        <PosSettingsPanel />
      </TabPanel>
      <TabPanel active={activeTab === 'tax'}>
        <TaxGroupsSettingsPanel />
      </TabPanel>
      <TabPanel active={activeTab === 'devices'}>
        <div className="space-y-10">
          <PrintProfilesSettingsPanel />
          <DevicesSettingsPanel />
          <StoreServerPanel />
        </div>
      </TabPanel>
      <TabPanel active={activeTab === 'payments'}>
        <PaymentsSettingsPanel />
      </TabPanel>
      </div>
    </PageShell>
    </div>
  );
}
