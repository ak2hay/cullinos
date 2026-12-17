import posthog from 'posthog-js';
import { useAuthStore, type AuthUser } from '../stores/auth';

const KEY = (import.meta.env.VITE_POSTHOG_KEY as string | undefined)?.trim();

/** PostHog product analytics. No-op when VITE_POSTHOG_KEY is unset (local dev). */
export function initAnalytics() {
  if (!KEY) return;
  posthog.init(KEY, {
    api_host: import.meta.env.VITE_POSTHOG_HOST?.trim() || 'https://us.i.posthog.com',
    person_profiles: 'identified_only',
    capture_pageview: 'history_change',
    disable_session_recording: true,
  });

  const sync = (user: AuthUser | null, impersonation: boolean) => {
    // Super-admin impersonation must not pollute the tenant's analytics.
    if (!user || impersonation) {
      posthog.reset();
      return;
    }
    posthog.identify(user.id, { email: user.email, name: `${user.firstName} ${user.lastName}`.trim() });
    posthog.group('organization', user.organizationId, { name: user.organizationName });
  };

  const { user, impersonation } = useAuthStore.getState();
  sync(user, impersonation);
  useAuthStore.subscribe((state, prev) => {
    if (state.user?.id === prev.user?.id && state.impersonation === prev.impersonation) return;
    sync(state.user, state.impersonation);
  });
}
