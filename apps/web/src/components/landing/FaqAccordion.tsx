"use client";

import { ChevronDown } from "lucide-react";
import { useState } from "react";

interface FaqItem {
  id: string;
  question: string;
  answer: string;
}

const FAQ_ITEMS: readonly FaqItem[] = [
  {
    id: "wiso-elster",
    question: "Ersetzt das WISO oder Mein ELSTER?",
    answer:
      "Tax-Tracker zielt darauf ab, das manuelle Abtippen und Formular-Suchen durch strukturierte Chat-Erfassung und direkte ERiC-Übermittlung zu ersetzen. Die Web-App dient als Kontroll- und Prüfinstanz, während du Belege im Gespräch sammelst.",
  },
  {
    id: "depot",
    question: "Wie binde ich mein Depot oder Krypto-Wallets an?",
    answer:
      "Jahressteuerbescheinigungen (z. B. von Trade Republic als PDF) und Transaktionslisten werden über Belege strukturiert eingelesen und Anlage KAP sowie bei Krypto-Veräußerungen nach § 23 / § 22 Nr. 3 EStG der Anlage SO zugeordnet.",
  },
  {
    id: "legal",
    question: "Ist das legal — und ist das Steuerberatung?",
    answer:
      "Ja, als technisches Erfassungs-, Berechnungs- und Validierungswerkzeug. Tax-Tracker erbringt ausdrücklich keine Steuerberatung nach dem Steuerberatungsgesetz (StBerG): Alle Pauschalen und Grenzwerte werden deterministisch nach hinterlegten Regeln berechnet und über ERiC plausibilisiert.",
  },
  {
    id: "privacy",
    question: "Sieht das KI-Modell meine Steuernummer oder mein ELSTER-Zertifikat?",
    answer:
      "Nein. Zertifikatsdateien (.pfx) und Passwörter werden ausschließlich in der Web-Oberfläche hochgeladen und im isolierten ERiC-Prozess genutzt. Auch unnötige Identifikationsdaten werden nicht in den LLM-Prompt übertragen.",
  },
];

export function FaqAccordion() {
  const [openId, setOpenId] = useState<string | null>("wiso-elster");

  return (
    <section id="faq" className="mx-auto w-full max-w-3xl px-4 py-16 sm:px-6 sm:py-24">
      <div className="text-center">
        <span className="inline-block rounded-full bg-[#F7E8EF] px-3 py-1 text-xs font-semibold text-[#6B143C]">
          FAQ
        </span>
        <h2 className="mt-4 text-3xl font-bold tracking-[-0.03em] text-[#220B1E] sm:text-4xl">Häufige Fragen</h2>
        <p className="mt-3 text-base text-[#70536A]">
          Klare Antworten zu ELSTER, Belegen, Datenschutz und rechtlichem Rahmen.
        </p>
      </div>

      <div className="mt-10 divide-y divide-[#EBDBE5] rounded-[12px] border border-[#EBDBE5] bg-white px-5 shadow-[var(--shadow-card)] sm:px-7">
        {FAQ_ITEMS.map((item) => {
          const isOpen = openId === item.id;
          return (
            <div key={item.id} className="py-5">
              <button
                type="button"
                aria-expanded={isOpen}
                aria-controls={`faq-panel-${item.id}`}
                onClick={() => setOpenId(isOpen ? null : item.id)}
                className="flex w-full items-center justify-between gap-4 text-left focus-visible:rounded-[8px] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#6B143C]"
              >
                <span className="text-base font-semibold tracking-[-0.01em] text-[#220B1E]">{item.question}</span>
                <ChevronDown
                  className={`h-4 w-4 shrink-0 text-[#70536A] transition-transform duration-200 ease-out ${
                    isOpen ? "rotate-180 text-[#6B143C]" : ""
                  }`}
                  strokeWidth={1.75}
                />
              </button>

              {isOpen ? (
                <div
                  id={`faq-panel-${item.id}`}
                  className="animate-stage-enter mt-3 pr-8 text-sm leading-relaxed text-[#70536A]"
                >
                  {item.answer}
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
    </section>
  );
}
