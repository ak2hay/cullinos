import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { useState } from 'react';
import { ArrowRight, Crown, X } from 'lucide-react';
import type { OrganizationCurrent } from '@/lib/api';

const TOP_PLAN_SLUG = 'enterprise';
// Session-only: the card comes back next session so trial reminders aren't lost.
const DISMISS_KEY = 'cullinos.upgradeCard.dismissed';

function trialDaysLeft(trialEndsAt: string | null | undefined): number | null {
  if (!trialEndsAt) return null;
  const ms = new Date(trialEndsAt).getTime() - Date.now();
  return ms > 0 ? Math.ceil(ms / 86_400_000) : null;
}

export function upgradeCardState(
  org: Pick<OrganizationCurrent, 'planSlug' | 'subscriptionStatus' | 'trialEndsAt'>,
) {
  const onTrial = org.subscriptionStatus === 'trial';
  return {
    // Self-signup trials run on Enterprise, so only a paid Enterprise tenant has nothing to upgrade to.
    hidden: org.planSlug === TOP_PLAN_SLUG && !onTrial,
    daysLeft: onTrial ? trialDaysLeft(org.trialEndsAt) : null,
  };
}

export function UpgradeCard({
  org,
  onNavigate,
}: {
  org: OrganizationCurrent | undefined;
  onNavigate?: () => void;
}) {
  const { t } = useTranslation();
  const [dismissed, setDismissed] = useState(() => sessionStorage.getItem(DISMISS_KEY) === '1');
  if (dismissed || !org) return null;
  const { hidden, daysLeft } = upgradeCardState(org);
  if (hidden) return null;

  return (
    <div className="relative overflow-hidden rounded-xl border border-brand-primary/25 bg-gradient-to-br from-brand-primary/15 via-brand-primary/5 to-transparent p-4">
      <button
        type="button"
        onClick={() => {
          sessionStorage.setItem(DISMISS_KEY, '1');
          setDismissed(true);
        }}
        aria-label={t('common.close', 'Close')}
        title={t('common.close', 'Close')}
        className="absolute right-2 top-2 rounded-md p-1 text-text-muted transition-colors hover:bg-hover hover:text-text-primary"
      >
        <X size={14} aria-hidden="true" />
      </button>
      <div className="flex items-center gap-2 pr-6">
        <Crown size={18} className="text-brand-primary" aria-hidden="true" />
        <p className="text-sm font-semibold text-text-primary">
          {t('shell.upgrade.title', 'Grow with Cullinos')}
        </p>
      </div>
      <p className="mt-1.5 text-xs leading-relaxed text-text-secondary">
        {daysLeft != null
          ? t('shell.upgrade.trial', {
              count: daysLeft,
              defaultValue: 'Your trial ends in {{count}} days. Pick a plan to keep going.',
            })
          : t('shell.upgrade.body', 'Unlock advanced features for multi-outlet and central kitchen.')}
      </p>
      <Link
        to="/billing"
        onClick={onNavigate}
        className="group mt-3 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-brand-primary px-3 py-2 text-sm font-semibold text-on-brand transition-colors hover:bg-brand-primary-dark"
      >
        {t('shell.upgrade.cta', 'Upgrade plan')}
        <ArrowRight size={16} className="transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
      </Link>
    </div>
  );
}
