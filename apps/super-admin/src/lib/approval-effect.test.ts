import { describe, expect, it } from 'vitest';
import { PLAN_CHANGE_BILLING_EFFECT, SUSPEND_BILLING_EFFECT, approvalEffect } from './approval-effect';

describe('approvalEffect', () => {
  it('explains that suspend does not stop Razorpay billing', () => {
    const text = approvalEffect('tenants.suspend', { reason: 'Unpaid invoices' });
    expect(text).toContain(SUSPEND_BILLING_EFFECT);
    expect(text).toContain('Reason: Unpaid invoices.');
    expect(text).toContain('not cancelled');
  });

  it('explains a plan change, including a cancellation', () => {
    const text = approvalEffect('subscriptions.change', { planSlug: 'professional', status: 'cancelled' });
    expect(text).toContain('Changes the subscription to professional (cancelled).');
    expect(text).toContain(PLAN_CHANGE_BILLING_EFFECT);
    expect(text).toContain('does not start a new charge');
  });

  it('explains manual onboard and outlet delete', () => {
    expect(approvalEffect('tenants.onboard', { companyName: 'Spice Route', ownerEmail: 'owner@spice.test' })).toContain(
      'Creates Spice Route · owner@spice.test',
    );
    expect(approvalEffect('outlets.delete', {})).toContain('Deletes this outlet');
  });

  it('returns null for actions without a plain description', () => {
    expect(approvalEffect('tenants.delete', { reason: 'gone' })).toBeNull();
  });
});
