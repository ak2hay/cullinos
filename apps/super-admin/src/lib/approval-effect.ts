/** Plain description of what approval will do. Null when this action has no written sentence. */
export function approvalEffect(actionKey: string, bodyPreview: unknown): string | null {
  if (actionKey === 'tenants.suspend') {
    const reason = textField(bodyPreview, 'reason');
    return reason ? `${SUSPEND_BILLING_EFFECT} Reason: ${reason}.` : SUSPEND_BILLING_EFFECT;
  }
  if (actionKey === 'tenants.onboard') {
    const name = textField(bodyPreview, 'companyName');
    const email = textField(bodyPreview, 'ownerEmail');
    const who = [name, email].filter(Boolean).join(' · ');
    return who
      ? `Creates ${who}. The reporting manager must approve before the restaurant exists.`
      : 'Creates a restaurant, its first outlet, and an owner login. The reporting manager must approve before it exists.';
  }
  if (actionKey === 'outlets.delete') {
    return 'Deletes this outlet. Outlets that already have orders cannot be deleted. The reporting manager must approve before it runs.';
  }
  if (actionKey === 'subscriptions.change') {
    const plan = textField(bodyPreview, 'planSlug') || textField(bodyPreview, 'planId');
    const status = textField(bodyPreview, 'status');
    const change = plan || status
      ? `Changes the subscription${plan ? ` to ${plan}` : ''}${status ? ` (${status})` : ''}. `
      : '';
    return `${change}${PLAN_CHANGE_BILLING_EFFECT}`;
  }
  return null;
}

export const SUSPEND_BILLING_EFFECT =
  'Staff are signed out and cannot sign in until the restaurant is reactivated. SaaS billing continues: the Razorpay subscription is not cancelled.';

export const PLAN_CHANGE_BILLING_EFFECT =
  'Entitlements follow the new plan. A trial stays a trial when the plan changes. Status cancelled cancels the Razorpay subscription. Any other plan change updates the Razorpay plan only when a Razorpay subscription already exists. This does not start a new charge by itself.';

function textField(body: unknown, key: string): string {
  if (!body || typeof body !== 'object') return '';
  const value = (body as Record<string, unknown>)[key];
  return typeof value === 'string' ? value.trim() : '';
}
