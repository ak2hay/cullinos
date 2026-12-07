import { Suspense } from 'react';
import { createMetadata } from '@/lib/metadata';
import { ThankYouScreen } from './ThankYouScreen';

export const metadata = {
  ...createMetadata({
    title: 'Thank you',
    description: 'Thanks for contacting Cullinos. We will get back to you shortly.',
    path: '/thank-you',
  }),
  robots: { index: false, follow: false },
};

export default function ThankYouPage() {
  return (
    <Suspense>
      <ThankYouScreen />
    </Suspense>
  );
}
