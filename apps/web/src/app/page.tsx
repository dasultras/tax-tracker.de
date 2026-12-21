import { connection } from "next/server";
import { DataSafety } from "@/components/landing/data-safety";
import { Faq } from "@/components/landing/faq";
import { Hero } from "@/components/landing/hero";
import { HowItWorks } from "@/components/landing/how-it-works";
import { Installation } from "@/components/landing/installation";
import { PublicConnect } from "@/components/landing/public-connect";
import { SiteFooter } from "@/components/landing/site-footer";
import { SiteHeader } from "@/components/landing/site-header";
import { mcpUrl } from "@/lib/api";

export default async function HomePage() {
  await connection();

  return (
    <>
      <SiteHeader />
      <main>
        <Hero mcpUrl={mcpUrl} />
        <HowItWorks />
        <PublicConnect mcpUrl={mcpUrl} />
        <DataSafety />
        <Installation />
        <Faq />
      </main>
      <SiteFooter />
    </>
  );
}
