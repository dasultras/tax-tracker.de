import { ArrowRight } from "lucide-react";
import Link from "next/link";

export function HeroStage() {
  return (
    <section
      id="top"
      className="mx-auto flex w-full max-w-5xl flex-col items-center justify-center px-4 pt-24 pb-12 text-center sm:min-h-[calc(80svh-4rem)] sm:px-6 sm:pt-28 sm:pb-16"
    >
      <h1
        className="animate-hero-rise text-5xl font-bold tracking-[-0.04em] text-[#220B1E] sm:text-7xl lg:text-8xl"
        style={{ animationDelay: "0ms" }}
      >
        Tax-Tracker
      </h1>

      <p
        className="animate-hero-rise mt-5 max-w-2xl text-lg leading-relaxed text-[#70536A] sm:mt-6 sm:text-2xl sm:leading-[1.4]"
        style={{ animationDelay: "120ms" }}
      >
        Belege per Claude oder ChatGPT erfassen. Deterministisch prüfen. Direkt über ERiC an ELSTER senden.
      </p>

      <div
        className="animate-hero-rise mt-9 flex flex-wrap items-center justify-center gap-3 sm:mt-10"
        style={{ animationDelay: "240ms" }}
      >
        <Link
          href="/demo"
          className="inline-flex items-center gap-2 rounded-full bg-[#6B143C] px-7 py-3.5 text-[15px] font-semibold text-white transition-all duration-150 ease-out hover:bg-[#571031] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6B143C] active:scale-[0.97]"
        >
          <span>Web-App Mock öffnen</span>
          <ArrowRight className="h-4 w-4" strokeWidth={1.75} />
        </Link>

        <a
          href="#ablauf"
          className="inline-flex items-center rounded-full border border-[#EBDBE5] bg-white px-7 py-3.5 text-[15px] font-semibold text-[#220B1E] transition-all duration-150 ease-out hover:border-[#D9C0D0] hover:bg-[#FAF8FB] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6B143C] active:scale-[0.97]"
        >
          So funktioniert es
        </a>
      </div>
    </section>
  );
}
