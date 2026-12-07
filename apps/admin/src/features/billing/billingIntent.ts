export type BillingCycle = 'monthly' | 'yearly';
export type BillingIntent = { plan?: string; cycle?: BillingCycle };

const KEY = 'cullinos.billing.intent';
const SLUG = /^[a-z0-9_-]{1,40}$/;

/** Plan/cycle picked on the marketing site (?plan=starter&cycle=yearly). */
export function parseBillingIntent(search: string): BillingIntent {
  const params = new URLSearchParams(search);
  const plan = params.get('plan')?.toLowerCase();
  const cycle = params.get('cycle');
  return {
    ...(plan && SLUG.test(plan) ? { plan } : {}),
    ...(cycle === 'monthly' || cycle === 'yearly' ? { cycle } : {}),
  };
}

// shortcut: stored per browser, so a signup on another device falls back to Billing defaults.
export function saveBillingIntent(search: string) {
  const intent = parseBillingIntent(search);
  if (!intent.plan && !intent.cycle) return;
  try {
    localStorage.setItem(KEY, JSON.stringify(intent));
  } catch {
    /* storage unavailable */
  }
}

/** URL params win over what was saved at signup. */
export function readBillingIntent(search: string): BillingIntent {
  let saved: BillingIntent = {};
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as BillingIntent;
      saved = parseBillingIntent(
        new URLSearchParams({ plan: parsed.plan ?? '', cycle: parsed.cycle ?? '' }).toString(),
      );
    }
  } catch {
    /* ignore corrupt storage */
  }
  return { ...saved, ...parseBillingIntent(search) };
}
