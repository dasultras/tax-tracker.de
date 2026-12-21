import { connection } from "next/server";
import Link from "next/link";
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
        <DataSafety />
        <Installation />
        <section id="verbinden" aria-labelledby="verbinden-titel" className="border-y bg-card py-20 sm:py-28">
          <div className="mx-auto max-w-[80rem] px-5 sm:px-8">
            <h2
              id="verbinden-titel"
              className="max-w-[40rem] text-[clamp(1.875rem,2vw+1rem,2.75rem)] leading-[1.1] font-bold tracking-[-0.03em]"
            >
              In 2 Schritten verbunden<span className="text-accent">.</span>
            </h2>
            <div className="mt-10">
              <PublicConnect mcpUrl={mcpUrl} />
            </div>
            <p className="mt-8 text-sm text-muted-foreground">
              Voraussetzung: eine eigene Instanz, siehe{" "}
              <a href="#installation" className="underline underline-offset-4">
                Self-Hosting
              </a>
              . Dein ELSTER-Zertifikat brauchst du erst für die Abgabe in der{" "}
              <Link href="/app/zertifikate" className="underline underline-offset-4">
                Web-App
              </Link>
              .
            </p>
          </div>
        </section>
        <Faq />
      </main>
      <SiteFooter />
    </>
  );
}
