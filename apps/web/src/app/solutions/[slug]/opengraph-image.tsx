import { getSeoDraft, seoDraftSlugs } from '@/lib/seo-drafts';
import { ogContentType, ogSize, renderOgImage } from '@/lib/og-image';

export const alt = 'Cullinos — Restaurant POS solutions';
export const size = ogSize;
export const contentType = ogContentType;

const TITLES: Record<string, string> = {
  bakeries: 'Bakery POS and production',
  cafes: 'Cafe and coffee shop POS',
  chains: 'Multi-outlet restaurant POS',
  hospitality: 'Hotel F&B POS',
  restaurants: 'Restaurant POS for full service',
};

export function generateStaticParams() {
  // food-trucks has its own page (no offline-billing claim; the POS needs the API online).
  return seoDraftSlugs('/solutions')
    .filter((slug) => slug !== 'food-trucks')
    .map((slug) => ({ slug }));
}

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return renderOgImage(TITLES[slug] ?? getSeoDraft(`/solutions/${slug}`)?.h1 ?? 'Restaurant POS');
}
