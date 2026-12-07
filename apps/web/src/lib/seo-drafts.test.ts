import { describe, expect, it } from 'vitest';
import { listSeoDrafts } from './seo-drafts';

const LIVE_ROUTES = new Set([
  '/',
  '/features',
  '/pricing',
  '/integrations',
  '/about',
  '/contact',
  '/faq',
  '/blog',
  '/privacy',
  '/terms',
]);

describe('SEO drafts', () => {
  const drafts = listSeoDrafts();
  const urls = new Set(drafts.map((draft) => draft.url));

  it('ships the 36 pages together', () => {
    expect(drafts).toHaveLength(36);
    expect(urls.has('/blog/kitchen-display-vs-paper-kot')).toBe(true);
    expect(urls.has('/blog/qr-menu-ordering-guide')).toBe(true);
    expect(urls.has('/blog/restaurant-inventory-wastage-control')).toBe(true);
  });

  it('resolves internal links and leaves no confirm tags', () => {
    for (const draft of drafts) {
      const packed = `${draft.body}\n${JSON.stringify(draft.jsonLd)}`;
      expect(packed).not.toContain('{{confirm');
      expect(packed).not.toContain('{{LAST_REVIEWED_DATE}}');
      expect(packed).not.toContain('{{PUBLISH_DATE}}');
      expect(packed).not.toContain('{{OG_IMAGE_URL}}');
      expect(packed).not.toContain('{{link ');

      const links = [...draft.body.matchAll(/\]\((\/[^)\s]+)\)/g)].map((match) =>
        match[1].split('?')[0].split('#')[0].replace(/\/$/, '') || '/',
      );
      for (const href of links) {
        expect(urls.has(href) || LIVE_ROUTES.has(href), `${draft.url} → ${href}`).toBe(true);
      }
    }
  });

  it('does not claim Zomato or Swiggy integration is live on product pages', () => {
    for (const draft of drafts) {
      if (!draft.url.startsWith('/features/') && !draft.url.startsWith('/solutions/')) continue;
      const text = `${draft.title} ${draft.description} ${draft.body}`.toLowerCase();
      if (text.includes('swiggy') || text.includes('zomato')) {
        expect(text).toContain('coming soon');
      }
    }
  });

  // Cullinos is cloud-based and needs internet; drafts must not promise offline billing.
  it('does not promise offline operation or show prices as excl. GST', () => {
    for (const draft of drafts) {
      const text = `${draft.title} ${draft.description} ${draft.body} ${JSON.stringify(draft.jsonLd)}`;
      expect(text, draft.url).not.toMatch(/offline|without internet|internet (drops|goes down|is down)|excl\. GST|excluding GST/i);
    }
  });
});
