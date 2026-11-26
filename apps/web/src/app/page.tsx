import { DataSafety } from "@/components/landing/data-safety";
import { Faq } from "@/components/landing/faq";
import { FeatureBento } from "@/components/landing/feature-bento";
import { Hero } from "@/components/landing/hero";
import { HowItWorks } from "@/components/landing/how-it-works";
import { Installation } from "@/components/landing/installation";
import { PaperToApp } from "@/components/landing/paper-to-app";
import { PublicConnect } from "@/components/landing/public-connect";
import { SiteFooter } from "@/components/landing/site-footer";
import { SiteHeader } from "@/components/landing/site-header";

export default function HomePage() {
  return (
    <>
      <SiteHeader />
      <main>
        <Hero />
        <PaperToApp />
        <FeatureBento />
        <HowItWorks />
        <PublicConnect />
        <DataSafety />
        <Installation />
        <Faq />
      </main>
      <SiteFooter />
    </>
  );
}
