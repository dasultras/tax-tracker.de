import { NICHT_UNTERSTUETZT } from "@tax-tracker/shared/steuer/nicht-unterstuetzt";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";

const FRAGEN: { frage: string; antwort: string; liste?: readonly string[] }[] = [
  {
    frage: "Welche Formulare kann ich mit ELSTER übermitteln?",
    antwort:
      "Tax-Tracker unterstützt den Hauptvordruck ESt 1 A und die Anlagen N, KAP, SO, Sonderausgaben und Vorsorgeaufwand. In der Web-App kannst du die Erklärung mit ERiC prüfen, die PDF-Vorschau öffnen und den Versand an ELSTER bestätigen. Erprobt ist bisher die Testübermittlung. Für den Versand an ELSTER brauchst du eine eigene Hersteller-ID.",
  },
  {
    frage: "Was kann Tax-Tracker noch nicht?",
    antwort: "Brauchst du einen dieser Punkte, wäre deine Erklärung mit Tax-Tracker unvollständig:",
    liste: NICHT_UNTERSTUETZT,
  },
  {
    frage: "Wie binde ich mein Depot an?",
    antwort:
      "Eine direkte Depotanbindung gibt es nicht. Lade die Jahressteuerbescheinigung in der Web-App hoch. Im Chat nennst du die Beträge für die Anlage KAP.",
  },
  {
    frage: "Bietet Tax-Tracker Steuerberatung an?",
    antwort:
      "Nein. Tax-Tracker ordnet deine Angaben zu und prüft sie nach festen Regeln. Was du ansetzt, entscheidest du.",
  },
  {
    frage: "Was sieht das KI-Modell von mir?",
    antwort:
      "Je nach Freigabe sieht die KI Einträge, Beleg-Metadaten, den Arbeitskalender und welche Profilfelder ausgefüllt sind. Sie sieht auch, ob du ein gültiges ELSTER-Zertifikat hinterlegt und die aktuellen ELSTER-Datenschutzhinweise bestätigt hast. Wohnorte erscheinen nur mit neutraler Bezeichnung (z. B. „Aktueller Wohnort“) und Zeitraum, Tätigkeitsstätten mit dem KI-Namen, den du im Profil festlegst (Standard z. B. „Büro 1“), und Beschäftigungszeitraum. Name, Adressen, Steuernummer, Identifikationsnummer, IBAN, Zertifikat und Passwort gibt der Server nie heraus. Was du im Chat schreibst oder anhängst, verarbeitet dein Modellanbieter.",
  },
  {
    frage: "Was passiert, wenn sich das Modell irrt?",
    antwort:
      "Der Server prüft jeden Aufruf. Ungültige Angaben lehnt er mit einer Begründung ab, nichts wird halb gespeichert. Vor der Übermittlung validiert ERiC die Erklärung feldgenau, und in der Web-App kannst du jede Zuordnung von Hand korrigieren.",
  },
  {
    frage: "Wer betreibt den Server?",
    antwort:
      "Zum Einstieg betreibst du Tax-Tracker selbst mit Docker Compose. Den Chat verbindest du mit deiner eigenen Instanz. Ob es ein öffentliches Hosting geben wird, ist offen.",
  },
  {
    frage: "Brauche ich ein ELSTER-Zertifikat?",
    antwort:
      "Ja, für die Übermittlung. Du bekommst es kostenlos mit deinem Konto bei Mein ELSTER und lädst die Datei einmal in der Web-App hoch.",
  },
];

export function Faq() {
  return (
    <section id="faq" aria-labelledby="faq-titel" className="py-20 sm:py-28">
      <div className="mx-auto grid max-w-[80rem] gap-x-16 gap-y-8 px-5 sm:px-8 lg:grid-cols-12">
        <div className="lg:col-span-4">
          <h2
            id="faq-titel"
            className="text-[clamp(1.875rem,2vw+1rem,2.75rem)] leading-[1.1] font-bold tracking-[-0.03em] lg:sticky lg:top-28"
          >
            Häufige Fragen
          </h2>
        </div>
        <Accordion type="single" collapsible className="lg:col-span-8">
          {FRAGEN.map((eintrag) => (
            <AccordionItem key={eintrag.frage} value={eintrag.frage}>
              <AccordionTrigger className="py-5 text-lg font-semibold hover:no-underline **:data-[slot=accordion-trigger-icon]:mt-1 **:data-[slot=accordion-trigger-icon]:size-5">
                {eintrag.frage}
              </AccordionTrigger>
              <AccordionContent className="pb-6 text-base leading-relaxed text-muted-foreground">
                <p className="max-w-[65ch]">{eintrag.antwort}</p>
                {eintrag.liste ? (
                  <ul className="mt-2 max-w-[65ch] list-disc space-y-1 pl-5">
                    {eintrag.liste.map((punkt) => (
                      <li key={punkt}>{punkt}</li>
                    ))}
                  </ul>
                ) : null}
              </AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      </div>
    </section>
  );
}
