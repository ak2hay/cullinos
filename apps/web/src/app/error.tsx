'use client';

import Link from 'next/link';

export default function Error({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <section className="mx-auto flex min-h-[60vh] max-w-3xl flex-col items-center justify-center px-6 py-24 text-center lg:px-10">
      <h1 className="font-serif text-4xl font-medium text-text-primary md:text-5xl">
        Something went wrong
      </h1>
      <p className="mt-4 max-w-md text-sm leading-relaxed text-text-secondary md:text-base">
        This page hit an unexpected error. Try again, or head back home.
      </p>
      <div className="mt-10 flex flex-wrap items-center justify-center gap-4">
        <button type="button" onClick={reset} className="btn-pill-filled btn-pill">
          Try again
        </button>
        <Link href="/" className="btn-pill">
          Go home
        </Link>
      </div>
    </section>
  );
}
