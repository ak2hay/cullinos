import { notFound } from 'next/navigation';
import { SeoDraftView } from '@/components/marketing/SeoDraftView';
import { createMetadata } from '@/lib/metadata';
import { getSeoDraft } from '@/lib/seo-drafts';

export function generateMetadata() {
  const draft = getSeoDraft('/solutions');
  if (!draft) return {};
  return createMetadata({ title: draft.title, description: draft.description, path: '/solutions' });
}

export default function SolutionsHubPage() {
  const draft = getSeoDraft('/solutions');
  if (!draft) notFound();
  return <SeoDraftView draft={draft} />;
}
