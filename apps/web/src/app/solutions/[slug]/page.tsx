import { notFound } from 'next/navigation';
import { SeoDraftView } from '@/components/marketing/SeoDraftView';
import { createMetadata } from '@/lib/metadata';
import { getSeoDraft, seoDraftSlugs, STATIC_SOLUTION_SLUGS } from '@/lib/seo-drafts';

export const dynamicParams = false;

export function generateStaticParams() {
  return seoDraftSlugs('/solutions')
    .filter((slug) => !STATIC_SOLUTION_SLUGS.has(slug))
    .map((slug) => ({ slug }));
}

export function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  return params.then(({ slug }) => {
    const draft = getSeoDraft(`/solutions/${slug}`);
    if (!draft) notFound();
    return createMetadata({ title: draft.title, description: draft.description, path: `/solutions/${slug}` });
  });
}

export default async function SolutionPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const draft = getSeoDraft(`/solutions/${slug}`);
  if (!draft) notFound();
  return <SeoDraftView draft={draft} />;
}
