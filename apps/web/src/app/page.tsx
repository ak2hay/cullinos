import { CTABanner } from '@/components/marketing/CTABanner';
import { AllAppsShowcase } from '@/components/marketing/home/AllAppsShowcase';
import { ElevatorPitch } from '@/components/marketing/home/ElevatorPitch';
import { FeatureMatrix } from '@/components/marketing/home/FeatureMatrix';
import { FounderBand } from '@/components/marketing/FounderBand';
import { HomeHero } from '@/components/marketing/home/HomeHero';
import { HomePricingSection } from '@/components/marketing/home/HomePricingSection';
import { HowItWorks } from '@/components/marketing/home/HowItWorks';
import { IndiaDifferentiators } from '@/components/marketing/home/IndiaDifferentiators';
import { ReviewsSection } from '@/components/marketing/home/ReviewsSection';
import { createMetadata } from '@/lib/metadata';

export const metadata = createMetadata({ path: '' });

export default function HomePage() {
  return (
    <>
      <HomeHero />
      <ElevatorPitch />
      <HowItWorks />
      <AllAppsShowcase />
      <FeatureMatrix />
      <IndiaDifferentiators />
      <HomePricingSection />
      <ReviewsSection />
      <FounderBand />
      <CTABanner />
    </>
  );
}
