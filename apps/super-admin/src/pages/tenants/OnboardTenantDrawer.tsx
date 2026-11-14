import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { PhoneField, phoneFieldError } from '@cullinos/ui';
import {
  BUSINESS_TYPE_PARENT_LABELS,
  BUSINESS_TYPE_PARENTS,
  invalidGstin,
  QSR_SUBTYPE_LABELS,
  QSR_SUBTYPES,
  RESTAURANT_SIZE_LABELS,
  RESTAURANT_SIZES,
  resolveBusinessTypeFromParent,
  type BusinessTypeParent,
  type QsrSubtype,
  type RestaurantSize,
} from '@cullinos/shared';
import { inputClass, LabeledInput } from '@/components/common';
import { FormDrawer } from '@/components/ui';
import { ApprovalPendingError, superAdminApi, type PlanSummary } from '@/lib/api';
import { formatInr } from '@/lib/format';
import { DEFAULT_TRIAL_DAYS, MAX_TRIAL_DAYS, dateInputPlusDays, dateInputToTrialIso } from '@/lib/trial';

export type OnboardCredentials = {
  ownerEmail: string;
  temporaryPassword?: string;
  adminUrl: string;
  emailSent: boolean;
};

const FALLBACK_PLANS = ['starter', 'professional', 'enterprise'];

export function OnboardTenantDrawer({
  open,
  onClose,
  plans,
  onCreated,
  onSentForApproval,
}: {
  open: boolean;
  onClose: () => void;
  plans: PlanSummary[];
  onCreated: (credentials: OnboardCredentials) => void;
  onSentForApproval: (ref: string) => void;
}) {
  const queryClient = useQueryClient();
  const [companyName, setCompanyName] = useState('');
  const [outletName, setOutletName] = useState('Main Outlet');
  const [ownerName, setOwnerName] = useState('');
  const [ownerEmail, setOwnerEmail] = useState('');
  const [ownerPhone, setOwnerPhone] = useState('');
  const [city, setCity] = useState('');
  const [address, setAddress] = useState('');
  const [gstin, setGstin] = useState('');
  const [planSlug, setPlanSlug] = useState('professional');
  const [parentType, setParentType] = useState<BusinessTypeParent>('restaurant');
  const [qsrSubtype, setQsrSubtype] = useState<QsrSubtype>('cafe');
  const [restaurantSize, setRestaurantSize] = useState<RestaurantSize>('medium');
  const [trialEndsOn, setTrialEndsOn] = useState(() => dateInputPlusDays(DEFAULT_TRIAL_DAYS));
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [gstinError, setGstinError] = useState<string | null>(null);

  const businessType = useMemo(() => resolveBusinessTypeFromParent(parentType, qsrSubtype), [parentType, qsrSubtype]);

  function reset() {
    setCompanyName('');
    setOutletName('Main Outlet');
    setOwnerEmail('');
    setOwnerName('');
    setOwnerPhone('');
    setCity('');
    setAddress('');
    setGstin('');
    setParentType('restaurant');
    setQsrSubtype('cafe');
    setRestaurantSize('medium');
    setTrialEndsOn(dateInputPlusDays(DEFAULT_TRIAL_DAYS));
    setPhoneError(null);
    setGstinError(null);
  }

  const onboard = useMutation({
    mutationFn: superAdminApi.onboardRestaurant,
    onSuccess: (result) => {
      onCreated({
        ownerEmail: result.ownerEmail,
        temporaryPassword: result.temporaryPassword,
        adminUrl: result.adminUrl,
        emailSent: result.emailSent,
      });
      reset();
      onboard.reset();
      queryClient.invalidateQueries({ queryKey: ['super-admin', 'organizations'] });
    },
    onError: (err) => {
      if (err instanceof ApprovalPendingError) onSentForApproval(err.approval.ref);
    },
  });

  return (
    <FormDrawer
      open={open}
      onClose={onClose}
      title="Onboard restaurant"
      description="Creates the tenant, its first outlet, a subscription and a one-time owner password. Your reporting manager must approve before it is created."
      submitLabel="Create tenant"
      loading={onboard.isPending}
      error={onboard.error instanceof ApprovalPendingError ? null : onboard.error}
      onSubmit={() => {
        const nextPhoneError = phoneFieldError(ownerPhone, { required: true });
        const nextGstinError = invalidGstin(gstin);
        setPhoneError(nextPhoneError);
        setGstinError(nextGstinError);
        if (nextPhoneError || nextGstinError) return;
        onboard.mutate({
          companyName,
          outletName,
          ownerName: ownerName || undefined,
          ownerEmail,
          ownerPhone: ownerPhone.trim(),
          city: city.trim() || undefined,
          address: address.trim() || undefined,
          gstin: gstin.trim() || undefined,
          planSlug,
          businessType,
          restaurantSize: parentType === 'restaurant' ? restaurantSize : null,
          trialEndsAt: trialEndsOn ? dateInputToTrialIso(trialEndsOn) : undefined,
        });
      }}
    >
      <fieldset className="space-y-4">
        <legend className="mb-2 text-xs font-semibold uppercase tracking-wide text-text-muted">Business</legend>
        <LabeledInput label="Restaurant name">
          <input required value={companyName} onChange={(e) => setCompanyName(e.target.value)} className={inputClass} />
        </LabeledInput>
        <div className="grid gap-4 sm:grid-cols-2">
          <LabeledInput label="Business category">
            <select
              value={parentType}
              onChange={(e) => {
                const next = e.target.value as BusinessTypeParent;
                setParentType(next);
                if (next === 'qsr') setQsrSubtype('cafe');
              }}
              className={inputClass}
            >
              {BUSINESS_TYPE_PARENTS.map((p) => (
                <option key={p} value={p}>
                  {BUSINESS_TYPE_PARENT_LABELS[p]}
                </option>
              ))}
            </select>
          </LabeledInput>
          {parentType === 'restaurant' ? (
            <LabeledInput label="Restaurant size">
              <select value={restaurantSize} onChange={(e) => setRestaurantSize(e.target.value as RestaurantSize)} className={inputClass}>
                {RESTAURANT_SIZES.map((s) => (
                  <option key={s} value={s}>
                    {RESTAURANT_SIZE_LABELS[s]}
                  </option>
                ))}
              </select>
            </LabeledInput>
          ) : null}
          {parentType === 'qsr' ? (
            <LabeledInput label="QSR subcategory">
              <select value={qsrSubtype} onChange={(e) => setQsrSubtype(e.target.value as QsrSubtype)} className={inputClass}>
                {QSR_SUBTYPES.map((s) => (
                  <option key={s} value={s}>
                    {QSR_SUBTYPE_LABELS[s]}
                  </option>
                ))}
              </select>
            </LabeledInput>
          ) : null}
        </div>
        <LabeledInput label="First outlet name">
          <input required value={outletName} onChange={(e) => setOutletName(e.target.value)} className={inputClass} />
        </LabeledInput>
      </fieldset>

      <fieldset className="space-y-2 border-t border-line-subtle pt-4">
        <legend className="mb-2 text-xs font-semibold uppercase tracking-wide text-text-muted">Plan</legend>
        <div className="grid gap-2 sm:grid-cols-3">
          {(plans.length ? plans.map((p) => ({ slug: p.slug, name: p.name, price: p.priceMonthly })) : FALLBACK_PLANS.map((s) => ({ slug: s, name: s, price: null }))).map(
            (p) => (
              <label
                key={p.slug}
                className={`cursor-pointer rounded-xl border p-3 text-sm transition ${
                  planSlug === p.slug ? 'border-accent bg-accent/5 ring-2 ring-accent/20' : 'border-line hover:border-line-strong'
                }`}
              >
                <input type="radio" name="plan" value={p.slug} checked={planSlug === p.slug} onChange={() => setPlanSlug(p.slug)} className="sr-only" />
                <span className="block font-medium capitalize">{p.name}</span>
                <span className="block text-xs text-text-muted">{p.price != null ? `${formatInr(Number(p.price))} / month` : p.slug}</span>
              </label>
            ),
          )}
        </div>
        <div className="pt-2">
          <LabeledInput label="Trial ends on" hint={`Defaults to ${DEFAULT_TRIAL_DAYS} days from today. You can extend it later from the tenant page.`}>
            <input
              type="date"
              required
              value={trialEndsOn}
              min={dateInputPlusDays(1)}
              max={dateInputPlusDays(MAX_TRIAL_DAYS)}
              onChange={(e) => setTrialEndsOn(e.target.value)}
              className={inputClass}
            />
          </LabeledInput>
        </div>
      </fieldset>

      <fieldset className="space-y-4 border-t border-line-subtle pt-4">
        <legend className="mb-2 text-xs font-semibold uppercase tracking-wide text-text-muted">Owner</legend>
        <LabeledInput label="Owner name">
          <input value={ownerName} onChange={(e) => setOwnerName(e.target.value)} className={inputClass} />
        </LabeledInput>
        <LabeledInput
          label="Owner email (Admin login)"
          hint="Must be unique. Do not use your platform admin email. A one-time password is generated automatically."
        >
          <input type="email" required value={ownerEmail} onChange={(e) => setOwnerEmail(e.target.value)} className={inputClass} />
        </LabeledInput>
        <PhoneField
          label="Phone"
          required
          value={ownerPhone}
          error={phoneError ?? undefined}
          onChange={(value) => {
            setOwnerPhone(value);
            setPhoneError(null);
          }}
        />
        <LabeledInput label="City">
          <input value={city} onChange={(e) => setCity(e.target.value)} className={inputClass} />
        </LabeledInput>
        <LabeledInput label="Address">
          <input value={address} onChange={(e) => setAddress(e.target.value)} className={inputClass} />
        </LabeledInput>
        <LabeledInput label="GSTIN" hint={gstinError ? undefined : 'Optional.'}>
          <input
            value={gstin}
            aria-invalid={Boolean(gstinError)}
            onChange={(e) => {
              setGstin(e.target.value.toUpperCase());
              setGstinError(null);
            }}
            placeholder="27AAAAA0000A1Z5"
            className={inputClass}
          />
        </LabeledInput>
        {gstinError ? <p className="text-xs text-status-error">{gstinError}</p> : null}
      </fieldset>
    </FormDrawer>
  );
}
