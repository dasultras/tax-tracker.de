import { FaqAccordion } from "@/components/landing/FaqAccordion";
import { Footer } from "@/components/landing/Footer";
import { HeroStage } from "@/components/landing/HeroStage";
import { InstallSection } from "@/components/landing/InstallSection";
import { McpShowcase } from "@/components/landing/McpShowcase";
import { Navbar } from "@/components/landing/Navbar";
import { PipelineSection } from "@/components/landing/PipelineSection";
import { SecuritySection } from "@/components/landing/SecuritySection";
import { api } from "@/lib/api";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const health = await api.api.v1.health.get({ fetch: { signal: AbortSignal.timeout(3000) } }).catch(() => null);
  const isBackendOnline = health?.data?.status === "ok";

  return (
    <div className="flex min-h-svh flex-col bg-[#FAF8FB]">
      <Navbar />
      <main className="flex-1">
        <HeroStage />
        <PipelineSection />
        <McpShowcase />
        <SecuritySection />
        <InstallSection />
        <FaqAccordion />
      </main>
      <Footer isBackendOnline={isBackendOnline} />
    </div>
  );
}
