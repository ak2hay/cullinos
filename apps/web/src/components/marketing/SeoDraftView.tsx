import Link from 'next/link';
import ReactMarkdown from 'react-markdown';
import type { SeoDraft } from '@/lib/seo-drafts';

export function SeoDraftView({ draft }: { draft: SeoDraft }) {
  return (
    <>
      {draft.jsonLd ? (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(draft.jsonLd) }}
        />
      ) : null}
      <article className="prose-marketing mx-auto max-w-3xl px-4 py-12">
        <ReactMarkdown
          components={{
            a: ({ href, children }) => {
              const isExternal = href?.startsWith('http');
              if (isExternal) {
                return (
                  <a href={href} target="_blank" rel="noopener noreferrer">
                    {children}
                  </a>
                );
              }
              return <Link href={href ?? '#'}>{children}</Link>;
            },
          }}
        >
          {draft.body}
        </ReactMarkdown>
      </article>
    </>
  );
}
