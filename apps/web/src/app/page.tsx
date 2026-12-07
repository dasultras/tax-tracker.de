import { parseEnv } from "@tax-tracker/shared/env";
import { connection } from "next/server";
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

export default async function HomePage() {
  await connection();
  const { BETTER_AUTH_URL } = parseEnv(process.env);
  const mcpUrl = new URL("/mcp", new URL(BETTER_AUTH_URL).origin).href;

  return (
    <>
      <SiteHeader />
      <main>
        <Hero mcpUrl={mcpUrl} />
        <PaperToApp />
        <FeatureBento />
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
