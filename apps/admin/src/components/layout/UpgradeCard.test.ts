import { describe, expect, it } from 'vitest';
import { upgradeCardState } from './UpgradeCard';

const inDays = (d: number) => new Date(Date.now() + d * 86_400_000 - 60_000).toISOString();

describe('upgradeCardState', () => {
  it('shows the trial countdown on the Enterprise signup trial', () => {
    expect(
      upgradeCardState({ planSlug: 'enterprise', subscriptionStatus: 'trial', trialEndsAt: inDays(12) }),
    ).toEqual({ hidden: false, daysLeft: 12 });
  });

  it('hides for a paid Enterprise tenant', () => {
    expect(upgradeCardState({ planSlug: 'enterprise', subscriptionStatus: 'active', trialEndsAt: null }).hidden).toBe(true);
  });

  it('shows the generic upsell, not a countdown, on a paid lower plan', () => {
    expect(
      upgradeCardState({ planSlug: 'starter', subscriptionStatus: 'active', trialEndsAt: inDays(5) }),
    ).toEqual({ hidden: false, daysLeft: null });
  });
});
