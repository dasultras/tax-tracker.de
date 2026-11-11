import { DataSafety } from "@/components/landing/data-safety";
import { Faq } from "@/components/landing/faq";
import { Hero } from "@/components/landing/hero";
import { HowItWorks } from "@/components/landing/how-it-works";
import { Installation } from "@/components/landing/installation";
import { SiteFooter } from "@/components/landing/site-footer";
import { SiteHeader } from "@/components/landing/site-header";

export default function HomePage() {
  return (
    <>
      <SiteHeader />
      <main>
        <Hero />
        <HowItWorks />
        <DataSafety />
        <Installation />
        <Faq />
      </main>
      <SiteFooter />
    </>
  );
}
