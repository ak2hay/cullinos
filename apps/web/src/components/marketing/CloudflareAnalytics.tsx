'use client';

import Script from 'next/script';
import posthog from 'posthog-js';
import { useEffect, useState } from 'react';
import { getCookieConsent, type CookieConsent } from '@/components/marketing/CookieBanner';

/** Cloudflare Web Analytics + PostHog — only loaded after cookie consent is accepted. */
export function CloudflareAnalytics() {
  const token = process.env.NEXT_PUBLIC_CF_WEB_ANALYTICS_TOKEN;
  const [consent, setConsent] = useState<CookieConsent | null>(null);

  useEffect(() => {
    const refresh = () => setConsent(getCookieConsent());
    refresh();
    const onStorage = (e: StorageEvent) => {
      if (e.key === 'cullinos-cookie-consent') refresh();
    };
    window.addEventListener('storage', onStorage);
    window.addEventListener('cullinos-cookie-consent', refresh);
    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('cullinos-cookie-consent', refresh);
    };
  }, []);

  useEffect(() => {
    const key = process.env.NEXT_PUBLIC_POSTHOG_KEY?.trim();
    if (!key) return;
    if (consent === 'accepted') {
      if (!posthog.__loaded) {
        posthog.init(key, {
          api_host: process.env.NEXT_PUBLIC_POSTHOG_HOST?.trim() || 'https://us.i.posthog.com',
          person_profiles: 'identified_only',
          capture_pageview: 'history_change',
          disable_session_recording: true,
        });
      } else {
        posthog.opt_in_capturing();
      }
    } else if (consent === 'declined' && posthog.__loaded) {
      posthog.opt_out_capturing();
    }
  }, [consent]);

  if (!token || consent !== 'accepted') return null;

  return (
    <Script
      id="cf-web-analytics"
      defer
      src="https://static.cloudflareinsights.com/beacon.min.js"
      data-cf-beacon={JSON.stringify({ token })}
      strategy="afterInteractive"
    />
  );
}
