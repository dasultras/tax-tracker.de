import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";

const FRAGEN = [
  {
    frage: "Ersetzt das WISO oder ELSTER?",
    antwort:
      "ELSTER ersetzt es nicht: Tax-Tracker prüft über ERiC, die offizielle Schnittstelle der Finanzverwaltung, und soll künftig direkt an ELSTER übermitteln. Ein Programm wie WISO brauchst du daneben nicht, solange deine Erklärung aus den unterstützten Anlagen besteht. Geplant sind zum Start N, KAP und SO.",
  },
  {
    frage: "Wie binde ich mein Depot an?",
    antwort:
      "Gar nicht direkt. Die Jahressteuerbescheinigung deiner Bank oder deines Brokers enthält Name und Adresse, lade sie deshalb in der Web-App hoch. Im Chat nennst du nur die Beträge oder hängst eine geschwärzte Fassung an, die Werte landen in der Anlage KAP. Für Krypto genügt der CSV-Export der Börse. Zugangsdaten oder API-Schlüssel braucht Tax-Tracker nie.",
  },
  {
    frage: "Ist das legal?",
    antwort:
      "Du erstellst und übermittelst deine eigene Steuererklärung, so wie mit jedem anderen Programm. Tax-Tracker ist keine Steuerberatung im Sinne des Steuerberatungsgesetzes: Es erfasst, ordnet, rechnet und prüft. Was du ansetzt, entscheidest du.",
  },
  {
    frage: "Was sieht das KI-Modell von mir?",
    antwort:
      "Über MCP Beträge und Kategorien, auch Angaben wie Kirchensteuer oder Gewerkschaftsbeiträge, sowie die Metadaten deiner Belege, damit es zuordnen kann. Steuernummer, Identifikationsnummer, Adresse und IBAN trägst du selbst in der Web-App ein; das Modell erfährt nur, ob das Feld gefüllt ist. Zertifikat und PIN gehen nie durch den Chat. Was du im Chat schreibst oder anhängst, verarbeitet dein Modellanbieter.",
  },
  {
    frage: "Was passiert, wenn sich das Modell irrt?",
    antwort:
      "Der Server prüft jeden Aufruf. Ungültige Angaben lehnt er mit einer Begründung ab, nichts wird halb gespeichert. Vor der Übermittlung validiert ERiC die Erklärung feldgenau, und in der Web-App kannst du jede Zuordnung von Hand korrigieren.",
  },
  {
    frage: "Public Server oder Self-Hosting: was ist der Unterschied?",
    antwort:
      "Beim Public Server trägst du nur den Connector ein und musst nichts selbst betreiben. Beim Self-Hosting startest du den Stack per Docker Compose auf deinem eigenen Server, Datenbank und Belege liegen dann ganz bei dir. Beides ist im Aufbau, die Bedienung im Chat und in der Web-App ist gleich.",
  },
  {
    frage: "Brauche ich ein ELSTER-Zertifikat?",
    antwort:
      "Ja, für die Übermittlung. Du bekommst es kostenlos mit deinem Konto bei Mein ELSTER und lädst die Datei einmal in der Web-App hoch.",
  },
] as const;

export function Faq() {
  return (
    <section id="faq" aria-labelledby="faq-titel" className="py-20 sm:py-28">
      <div className="mx-auto grid max-w-[76rem] gap-x-16 gap-y-8 px-5 sm:px-8 lg:grid-cols-12">
        <div className="lg:col-span-4">
          <h2
            id="faq-titel"
            className="text-[clamp(1.875rem,2vw+1rem,2.75rem)] leading-[1.1] font-bold tracking-[-0.03em] lg:sticky lg:top-28"
          >
            Häufige Fragen
          </h2>
        </div>
        <Accordion type="single" collapsible defaultValue={FRAGEN[0].frage} className="lg:col-span-8">
          {FRAGEN.map((eintrag) => (
            <AccordionItem key={eintrag.frage} value={eintrag.frage}>
              <AccordionTrigger className="py-5 text-lg font-semibold hover:no-underline **:data-[slot=accordion-trigger-icon]:mt-1 **:data-[slot=accordion-trigger-icon]:size-5">
                {eintrag.frage}
              </AccordionTrigger>
              <AccordionContent className="pb-6 text-base leading-relaxed text-muted-foreground">
                <p className="max-w-[65ch]">{eintrag.antwort}</p>
              </AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      </div>
    </section>
  );
}
