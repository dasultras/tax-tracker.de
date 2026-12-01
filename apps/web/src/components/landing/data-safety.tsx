import { Check, EyeOff, LockKeyhole, MessageSquareText, Minus } from "lucide-react";
import type { ReactNode } from "react";

interface Row {
  angabe: string;
  detail: string;
  beiDir: string;
  modell: "wert" | "metadaten" | "gefuellt" | "nie";
}

const ROWS: readonly Row[] = [
  { angabe: "Betrag und Kategorie", detail: "Monitor, Arbeitsmittel", beiDir: "329,00 €", modell: "wert" },
  { angabe: "Beleg", detail: "In der Web-App hochgeladen", beiDir: "monitor_rechnung.pdf", modell: "metadaten" },
  { angabe: "Steuernummer", detail: "Trägst du selbst ein", beiDir: "5•• / •••• / •••3", modell: "gefuellt" },
  { angabe: "IBAN", detail: "Trägst du selbst ein", beiDir: "DE•• •••• •••• •••• •••• 48", modell: "gefuellt" },
  {
    angabe: "ELSTER-Zertifikat und PIN",
    detail: "Nur in der Web-App",
    beiDir: "elster_zertifikat_2025.pfx",
    modell: "nie",
  },
];

const MODELL: Record<Row["modell"], ReactNode> = {
  wert: (
    <span className="inline-flex items-center gap-1.5 font-medium">
      <Check aria-hidden="true" className="size-4 text-success" />
      Den Wert
    </span>
  ),
  metadaten: (
    <span className="inline-flex items-center gap-1.5 font-medium">
      <EyeOff aria-hidden="true" className="size-4 text-accent" />
      Nur Metadaten
    </span>
  ),
  gefuellt: (
    <span className="inline-flex items-center gap-1.5 font-medium">
      <EyeOff aria-hidden="true" className="size-4 text-accent" />
      Nur „gefüllt“
    </span>
  ),
  nie: (
    <span className="inline-flex items-center gap-1.5 font-medium">
      <Minus aria-hidden="true" className="size-4 text-accent" />
      Nichts
    </span>
  ),
};

const KLASSEN = [
  {
    klasse: "A",
    titel: "Nie an die KI",
    icon: LockKeyhole,
    angaben: ["ELSTER-Zertifikat (.pfx)", "PIN", "Schlüssel"],
    beispiel: "elster_zertifikat_2025.pfx",
    verbleib: "Bleibt auf dem Server. Hochgeladen wird nur in der Web-App.",
  },
  {
    klasse: "B",
    titel: "Nur „gefüllt“",
    icon: EyeOff,
    angaben: ["Name", "Steuernummer", "Identifikationsnummer", "Adresse", "IBAN"],
    beispiel: "5•• / •••• / •••3",
    verbleib: "Trägst du selbst in der Web-App ein. Die KI erfährt nur, ob das Feld gefüllt ist.",
  },
  {
    klasse: "C",
    titel: "Im Chat verarbeitet",
    icon: MessageSquareText,
    angaben: ["Beträge", "Beleg-Metadaten", "Kategorien"],
    beispiel: "monitor_rechnung.pdf · 148 Tage",
    verbleib:
      "Nötig, damit die KI deine Angaben zuordnen kann. Belegdateien gibt der Server nie heraus, Chat-Anhänge gehen an deinen Chat-Anbieter.",
  },
] as const;

const FACTS = [
  {
    titel: "Selbst gehostet oder Public Server",
    text: "Mit Docker Compose betreibst du Tax-Tracker selbst, dann liegt die Datenbank bei dir. Der Public Server ist geplant.",
  },
  {
    titel: "Datensparsam nach Architektur",
    text: "Die Klassen sind Teil der Architektur, keine Einstellung. Was die KI nicht braucht, gibt der Server nicht heraus.",
  },
  {
    titel: "Abgabe nur durch dich",
    text: "An ELSTER geht nichts, bevor du es ausdrücklich bestätigt hast.",
  },
] as const;

export function DataSafety() {
  return (
    <section id="daten" aria-labelledby="daten-titel" className="bg-accent-subtle py-20 sm:py-28">
      <div className="mx-auto max-w-[76rem] px-5 sm:px-8">
        <div className="grid gap-x-16 gap-y-6 lg:grid-cols-12 lg:items-end">
          <h2
            id="daten-titel"
            className="text-[clamp(1.875rem,2vw+1rem,2.75rem)] leading-[1.1] font-bold tracking-[-0.03em] lg:col-span-6"
          >
            Was die KI sieht – und was nie<span className="text-accent">.</span>
          </h2>
          <p className="max-w-[36rem] text-lg leading-relaxed text-muted-foreground lg:col-span-6">
            Jede Angabe gehört zu einer von drei Datenklassen. Das Modell bekommt nur, was es zum Zuordnen braucht.
          </p>
        </div>

        <ul className="mt-12 grid gap-5 lg:grid-cols-3">
          {KLASSEN.map(({ klasse, titel, icon: Icon, angaben, beispiel, verbleib }) => (
            <li key={klasse} className="flex flex-col gap-5 rounded-2xl bg-card p-6">
              <div className="flex items-center gap-3">
                <span className="flex size-10 items-center justify-center rounded-full bg-accent-subtle">
                  <Icon aria-hidden="true" className="size-5 text-accent" />
                </span>
                <div>
                  <p className="text-xs font-bold tracking-[0.14em] text-accent uppercase">Klasse {klasse}</p>
                  <h3 className="text-lg font-semibold tracking-[-0.01em]">{titel}</h3>
                </div>
              </div>
              <ul className="flex flex-wrap gap-2">
                {angaben.map((angabe) => (
                  <li key={angabe} className="rounded-full border px-3 py-1 text-sm font-medium">
                    {angabe}
                  </li>
                ))}
              </ul>
              <p className="font-mono text-sm font-medium break-all text-muted-foreground">{beispiel}</p>
              <p className="mt-auto border-t pt-4 text-sm leading-relaxed text-muted-foreground">{verbleib}</p>
            </li>
          ))}
        </ul>

        <div className="mt-12 overflow-hidden rounded-2xl bg-card">
          <table className="w-full text-left">
            <caption className="sr-only">Welche Angaben das Modell sieht</caption>
            <thead>
              <tr className="border-b text-sm text-muted-foreground">
                <th scope="col" className="px-4 py-3.5 font-semibold sm:px-6">
                  Angabe
                </th>
                <th scope="col" className="hidden px-4 py-3.5 font-semibold sm:table-cell sm:px-6">
                  Bei dir in der Web-App
                </th>
                <th scope="col" className="px-4 py-3.5 font-semibold sm:px-6">
                  Das sieht das Modell
                </th>
              </tr>
            </thead>
            <tbody>
              {ROWS.map((row) => (
                <tr key={row.angabe} className="border-b last:border-b-0">
                  <th scope="row" className="px-4 py-4 align-top font-semibold sm:px-6">
                    {row.angabe}
                    <span className="mt-0.5 block text-sm font-normal text-muted-foreground">{row.detail}</span>
                    <span className="mt-1.5 block font-mono text-xs font-medium break-all text-muted-foreground sm:hidden">
                      {row.beiDir}
                    </span>
                  </th>
                  <td className="hidden px-4 py-4 align-top font-mono text-sm font-medium sm:table-cell sm:px-6">
                    {row.beiDir}
                  </td>
                  <td className="px-4 py-4 align-top sm:px-6">{MODELL[row.modell]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <dl className="mt-12 grid gap-x-12 gap-y-8 md:grid-cols-3">
          {FACTS.map((fact) => (
            <div key={fact.titel} className="border-t border-accent/25 pt-5">
              <dt className="text-lg font-semibold">{fact.titel}</dt>
              <dd className="mt-2 leading-relaxed text-muted-foreground">{fact.text}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
