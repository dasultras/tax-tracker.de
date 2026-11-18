import Link from "next/link";

interface FooterProps {
  isBackendOnline: boolean;
}

export function Footer({ isBackendOnline }: FooterProps) {
  return (
    <footer className="border-t border-[#EBDBE5] bg-white">
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-10 sm:px-6 sm:py-12">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div className="flex items-center gap-2.5">
            <span
              aria-hidden="true"
              className="flex h-7 w-7 items-center justify-center rounded-full bg-[#220B1E] text-xs font-semibold text-white"
            >
              T
            </span>
            <span className="text-sm font-bold tracking-[-0.02em] text-[#220B1E]">Tax-Tracker</span>
            <span className="text-xs text-[#70536A]">· Sovereign Velvet</span>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs text-[#70536A]">
            <Link href="/demo" className="font-medium text-[#220B1E] transition-colors hover:text-[#6B143C]">
              Web-App Mock
            </Link>
            <a href="#so-funktioniert-es" className="transition-colors hover:text-[#220B1E]">
              MCP Showcase
            </a>
            <a href="#sicherheit" className="transition-colors hover:text-[#220B1E]">
              Datenschutz
            </a>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#EBDBE5] bg-[#FAF8FB] px-3 py-1 font-medium text-[#220B1E]">
              <span
                aria-hidden="true"
                className={`h-1.5 w-1.5 rounded-full ${isBackendOnline ? "bg-[#166534]" : "bg-[#70536A]"}`}
              />
              <span className="tabular-nums-mono text-[11px]">
                Backend: {isBackendOnline ? "Erreichbar" : "Lokal offline (Mock-Vorschau)"}
              </span>
            </span>
          </div>
        </div>

        <p className="border-t border-[#EBDBE5] pt-6 text-xs leading-relaxed text-[#70536A]">
          Hinweis nach § 2 StBerG: Tax-Tracker bietet keine steuerliche Beratung und ersetzt keine Prüfung durch eine
          zugelassene Steuerberaterin oder einen Steuerberater. Die Anwendung dient ausschließlich der strukturierten
          Erfassung, deterministischen Berechnung nach hinterlegten Regeln sowie der technischen Plausibilitätsprüfung
          und Sortierung für ELSTER/ERiC.
        </p>
      </div>
    </footer>
  );
}
