import { cn } from "cn";
import { BatteryFull, Check, Signal, Wifi } from "lucide-react";
import type { ReactNode } from "react";
import { Amount } from "@/components/data-marks";
import { TaxTrackerMark } from "@/components/tax-tracker-logo";
import { formatEuro } from "@/lib/format";
import { ANLAGEN, BELEGE, HOMEOFFICE, JAHRESWERTE, SUMMEN, ZUORDNUNG, type Kategorie } from "@/lib/mock/tax-year";

const BELEG_KARTEN = BELEGE.filter((beleg) => beleg.id === "b-02" || beleg.id === "b-04");
const BELEG_LAGE = ["left-1 right-8 top-0 -rotate-3", "top-16 right-1 left-7 rotate-2"] as const;

const FORMATE = ["PDF", "Foto", "CSV"] as const;

const FELDER: readonly Kategorie[] = [
  "Arbeitsmittel",
  "Homeoffice",
  "Wege zur Arbeit",
  "Kapitalerträge",
  "Private Veräußerungsgeschäfte",
  "Berufsverbände",
];
const FELD_LAGE = ["-rotate-2", "rotate-1", "-rotate-1 sm:translate-y-2", "rotate-2", "-rotate-1", "rotate-1"] as const;

const HOMEOFFICE_ANTEIL = Math.round((HOMEOFFICE.tage / JAHRESWERTE.homeofficeHoechsttage) * 100);

function Tile({
  title,
  text,
  className,
  children,
}: {
  title: string;
  text: string;
  className: string;
  children: ReactNode;
}) {
  return (
    <article className={cn("flex flex-col gap-6 overflow-hidden rounded-3xl p-6 sm:p-8", className)}>
      <div>
        <h3 className="text-xl leading-tight font-bold tracking-[-0.02em] sm:text-2xl">{title}</h3>
        <p className="mt-2 max-w-[34rem] leading-relaxed text-muted-foreground">{text}</p>
      </div>
      {children}
    </article>
  );
}

export function FeatureBento() {
  return (
    <section id="features" aria-labelledby="features-titel" className="py-20 sm:py-28">
      <div className="mx-auto max-w-[76rem] px-5 sm:px-8">
        <div className="max-w-[44rem]">
          <h2
            id="features-titel"
            className="text-[clamp(1.875rem,2vw+1rem,2.75rem)] leading-[1.1] font-bold tracking-[-0.03em]"
          >
            Alles für deine Erklärung<span className="text-accent">.</span>
          </h2>
          <p className="mt-4 text-lg leading-relaxed text-muted-foreground">
            Vom Beleg im Chat bis zum fertigen Datensatz für ELSTER. Was gespeichert wird, liegt nachvollziehbar auf
            deinem Server.
          </p>
        </div>

        <div className="mt-12 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          <Tile
            title="Belege im Chat"
            text="Rechnung als PDF, Foto vom Kassenbon oder CSV-Export: Das Modell liest ihn im Chat aus, der Server prüft die Einträge und speichert sie in der richtigen Anlage."
            className="bg-[#EDE4F0] lg:row-span-2"
          >
            <ul className="relative my-auto h-36">
              {BELEG_KARTEN.map((beleg, index) => (
                <li
                  key={beleg.id}
                  className={cn(
                    "absolute rounded-2xl bg-card p-4 shadow-[0_12px_32px_-12px_rgb(34_11_30/0.3)] transition-transform duration-300 hover:rotate-0 motion-reduce:transition-none",
                    BELEG_LAGE[index],
                  )}
                >
                  <p className="flex items-baseline justify-between gap-3">
                    <span className="truncate font-mono text-sm font-semibold">{beleg.datei}</span>
                    <Amount value={beleg.betrag} className="text-sm text-accent" />
                  </p>
                  <p className="mt-1 truncate text-sm text-muted-foreground">
                    {beleg.titel} · {beleg.kategorie}
                  </p>
                </li>
              ))}
            </ul>
            <ul aria-label="Formate" className="flex flex-wrap gap-2">
              {FORMATE.map((format) => (
                <li key={format} className="rounded-full bg-card px-3.5 py-1.5 text-sm font-semibold shadow-sm">
                  {format}
                </li>
              ))}
              <li className="rounded-full bg-accent px-3.5 py-1.5 text-sm font-semibold text-accent-foreground shadow-sm">
                Chat MCP
              </li>
            </ul>
          </Tile>

          <Tile
            title="Pauschalen & Grenzen"
            text={`Die Homeoffice-Pauschale zählt ${formatEuro(HOMEOFFICE.satz)} je Tag, höchstens für ${JAHRESWERTE.homeofficeHoechsttage} Tage. Der Server rechnet die Grenze mit, du siehst sofort, was noch geht.`}
            className="bg-[#F6DFE8] lg:col-span-2"
          >
            <div className="rounded-2xl bg-card p-5 shadow-sm">
              <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
                <p className="font-semibold">Homeoffice-Tage</p>
                <p className="font-mono text-sm font-medium tabular-nums">
                  {HOMEOFFICE.tage} / {JAHRESWERTE.homeofficeHoechsttage} Tage
                </p>
              </div>
              <div
                role="meter"
                aria-label="Homeoffice-Tage"
                aria-valuemin={0}
                aria-valuemax={JAHRESWERTE.homeofficeHoechsttage}
                aria-valuenow={HOMEOFFICE.tage}
                className="mt-3 h-2.5 overflow-hidden rounded-full bg-muted"
              >
                <div className="h-full rounded-full bg-accent" style={{ width: `${HOMEOFFICE_ANTEIL}%` }} />
              </div>
              <div className="mt-3 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 text-sm">
                <p className="font-mono font-medium tabular-nums">
                  {formatEuro(HOMEOFFICE.betrag)} / max. {formatEuro(HOMEOFFICE.hoechstbetrag)}
                </p>
                <p className="font-semibold text-accent">
                  Noch <span className="font-mono tabular-nums">{HOMEOFFICE.resttage}</span> Tage möglich
                </p>
              </div>
            </div>
          </Tile>

          <Tile
            title="Fester Rechenkern"
            text="Sprachmodelle verrechnen sich. Summen, Pauschalen und Grenzwerte sind fester TypeScript-Code auf deinem Server, geprüft mit ERiC."
            className="bg-[#E3EFE8]"
          >
            <div className="mt-auto rounded-2xl bg-primary p-5 text-primary-foreground">
              <p className="text-sm text-primary-muted-foreground">{ANLAGEN.N.summenTitel}, Anlage N</p>
              <Amount value={SUMMEN.N} className="mt-1 block text-2xl font-semibold" />
              <p className="mt-3 inline-flex items-center gap-1.5 font-mono text-xs text-primary-muted-foreground">
                <Check aria-hidden="true" className="size-3.5 text-[#8FD3B0]" />
                ERiC 44.3.6.0
              </p>
            </div>
          </Tile>

          <Tile
            title="Anlagen N, KAP & SO"
            text="Arbeit, Depot und Krypto: Jeder Wert landet in der Anlage, in die er gehört."
            className="bg-[#F4ECE2]"
          >
            <ul className="mt-auto flex flex-col gap-2">
              {(["N", "KAP", "SO"] as const).map((anlage) => (
                <li
                  key={anlage}
                  className="flex items-baseline justify-between gap-3 rounded-xl bg-card px-4 py-3 shadow-sm"
                >
                  <span className="min-w-0">
                    <span className="block font-semibold">{ANLAGEN[anlage].titel}</span>
                    <span className="block truncate text-sm text-muted-foreground">{ANLAGEN[anlage].summenTitel}</span>
                  </span>
                  <Amount value={SUMMEN[anlage]} className="text-sm" />
                </li>
              ))}
            </ul>
          </Tile>

          <Tile
            title="Jede Zahl bis ins ELSTER-Feld"
            text="Jeder Betrag trägt seine ERiC-Feldkennung. Du siehst, aus welchem Beleg er stammt und wo er in der Erklärung steht."
            className="bg-[#F3E4DF] lg:col-span-2"
          >
            <ul className="flex flex-wrap gap-3 pb-2">
              {FELDER.map((kategorie, index) => (
                <li
                  key={kategorie}
                  className={cn(
                    "flex items-center gap-2.5 rounded-xl bg-card px-3.5 py-2.5 shadow-[0_8px_20px_-10px_rgb(34_11_30/0.25)]",
                    FELD_LAGE[index],
                  )}
                >
                  <code className="rounded-sm bg-accent-subtle px-1.5 py-0.5 font-mono text-xs font-semibold text-accent-subtle-foreground">
                    {ZUORDNUNG[kategorie].feld}
                  </code>
                  <span className="text-sm font-medium">
                    {kategorie === "Private Veräußerungsgeschäfte" ? "Krypto (Anlage SO)" : kategorie}
                  </span>
                </li>
              ))}
            </ul>
          </Tile>

          <Tile
            title="Abgabe nur nach Freigabe"
            text="Nichts geht automatisch ans Finanzamt. Die Übermittlung startest du selbst."
            className="bg-[#E6ECF2] pb-0 sm:pb-0"
          >
            <div
              aria-hidden="true"
              className="mx-auto mt-auto w-full max-w-[17rem] rounded-t-[2.75rem] border-x-[7px] border-t-[7px] border-[#111] bg-[#111]"
            >
              <div className="relative rounded-t-[2.3rem] bg-[#DCE4EC] px-3 pt-3 pb-5">
                <div className="flex items-center justify-between px-3 text-xs font-semibold">
                  <span className="tabular-nums">9:41</span>
                  <span className="flex items-center gap-1">
                    <Signal className="size-3.5" />
                    <Wifi className="size-3.5" />
                    <BatteryFull className="size-4" />
                  </span>
                </div>
                <div className="absolute top-2.5 left-1/2 h-6 w-[5.5rem] -translate-x-1/2 rounded-full bg-[#111]" />
                <div className="mt-7 rounded-2xl bg-card/90 p-3 shadow-sm backdrop-blur">
                  <div className="flex items-center gap-2 text-xs text-muted-foreground">
                    <TaxTrackerMark size={18} />
                    <span className="font-semibold text-foreground">Tax-Tracker</span>
                    <span className="ml-auto">jetzt</span>
                  </div>
                  <p className="mt-1.5 text-sm font-semibold">ERiC-Prüfung · Freigabe nötig</p>
                  <p className="mt-0.5 text-xs leading-snug text-muted-foreground">
                    Prüf offene Punkte in der Web-App und gib erst dann für ELSTER frei.
                  </p>
                </div>
              </div>
            </div>
          </Tile>
        </div>
      </div>
    </section>
  );
}
