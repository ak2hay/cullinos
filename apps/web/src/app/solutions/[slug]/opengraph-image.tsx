import { getSeoDraft, seoDraftSlugs, STATIC_SOLUTION_SLUGS } from '@/lib/seo-drafts';
import { ogContentType, ogSize, renderOgImage } from '@/lib/og-image';

export const alt = 'Cullinos — Restaurant POS solutions';
export const size = ogSize;
export const contentType = ogContentType;

const TITLES: Record<string, string> = {
  bakeries: 'Bakery POS and production',
  chains: 'Multi-outlet restaurant POS',
  hospitality: 'Hotel F&B POS',
};

export function generateStaticParams() {
  return seoDraftSlugs('/solutions')
    .filter((slug) => !STATIC_SOLUTION_SLUGS.has(slug))
    .map((slug) => ({ slug }));
}

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return renderOgImage(TITLES[slug] ?? getSeoDraft(`/solutions/${slug}`)?.h1 ?? 'Restaurant POS');
}
