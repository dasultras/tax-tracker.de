import { EyeOff, LockKeyhole, MessageSquareText } from "lucide-react";

const KLASSEN = [
  {
    klasse: "A",
    titel: "Nie an die KI",
    icon: LockKeyhole,
    angaben: ["ELSTER-Zertifikat (.pfx)", "Passwort", "Schlüssel"],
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

export function DataSafety() {
  return (
    <section id="daten" aria-labelledby="daten-titel" className="bg-accent-subtle py-20 sm:py-28">
      <div className="mx-auto max-w-[76rem] px-5 sm:px-8">
        <div className="grid gap-x-16 gap-y-6 lg:grid-cols-12 lg:items-end">
          <h2
            id="daten-titel"
            className="text-[clamp(1.875rem,2vw+1rem,2.75rem)] leading-[1.1] font-bold tracking-[-0.03em] lg:col-span-6"
          >
            Was die KI sieht
            <span className="block text-accent">und was nicht.</span>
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
      </div>
    </section>
  );
}
