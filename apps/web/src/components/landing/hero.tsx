import { ArrowDown } from "lucide-react";
import { HeroPaperSlot } from "@/components/landing/hero-paper-slot";
import { Button } from "@/components/ui/button";

export function Hero() {
  return (
    <section aria-labelledby="hero-titel" className="overflow-x-clip pt-8 pb-4 sm:pt-10 sm:pb-5">
      <div className="mx-auto max-w-[80rem] px-5 sm:px-8">
        <div className="mx-auto max-w-[60rem] text-center">
          <h1 id="hero-titel" className="text-[clamp(3rem,13vw,6rem)] leading-[0.92] font-extrabold tracking-[-0.04em]">
            Tax-Tracker<span className="text-accent">.</span>
          </h1>
          <p className="mx-auto mt-4 max-w-[41rem] text-base leading-[1.5] text-muted-foreground sm:mt-5 sm:text-lg">
            Erfasse deine Angaben im Chat und prüfe deine Steuererklärung in der Web-App.
          </p>
          <div className="mt-6 flex justify-center sm:mt-7">
            <Button
              asChild
              variant="accent"
              size="xl"
              className="rounded-full shadow-[0_8px_24px_-14px_rgb(107_20_60/0.45)]"
            >
              <a href="#verbinden">
                Loslegen
                <ArrowDown aria-hidden="true" data-icon="inline-end" />
              </a>
            </Button>
          </div>
        </div>

        <HeroPaperSlot className="mt-8 sm:mt-10" />

        <p className="mt-6 flex flex-wrap items-center justify-center gap-x-6 gap-y-1.5 text-center text-xs text-muted-foreground sm:mt-8">
          <span>ELSTER-Versand mit eigener Hersteller-ID</span>
          <a href="#fn-1" className="underline decoration-border hover:text-foreground">
            Keine Steuerberatung nach StBerG
          </a>
        </p>
      </div>
    </section>
  );
}
