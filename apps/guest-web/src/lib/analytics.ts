import posthog from 'posthog-js';

const KEY = (import.meta.env.VITE_POSTHOG_KEY as string | undefined)?.trim();

/**
 * Anonymous PostHog analytics for diners. Memory persistence = no cookies or
 * localStorage, and we never identify, so no consent banner is needed.
 */
export function initAnalytics() {
  if (!KEY) return;
  posthog.init(KEY, {
    api_host: import.meta.env.VITE_POSTHOG_HOST?.trim() || 'https://us.i.posthog.com',
    persistence: 'memory',
    person_profiles: 'identified_only',
    capture_pageview: 'history_change',
    disable_session_recording: true,
    mask_all_text: true,
  });
}
