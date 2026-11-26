"use client";

import { cn } from "cn";
import { Check, CircleAlert, Info, LoaderCircle, LockKeyhole, Send } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ScreenHeader, Surface, SurfaceTitle } from "@/components/app/screen";
import { FieldCode, HerkunftMark } from "@/components/data-marks";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { plural } from "@/lib/format";
import type { Anlage, Erklaerungszeile, Pruefmeldung, Stammfeld } from "@/lib/mock/tax-year";

type Reiter = "haupt" | Anlage;

const REITER: readonly { value: Reiter; label: string; short: string }[] = [
  { value: "haupt", label: "Hauptvordruck", short: "Haupt" },
  { value: "N", label: "Anlage N", short: "N" },
  { value: "KAP", label: "Anlage KAP", short: "KAP" },
  { value: "SO", label: "Anlage SO", short: "SO" },
];

const ANLAGEN_REITER: readonly Anlage[] = ["N", "KAP", "SO"];
const STNR_ID = "steuernummer";
const TRANSFERTICKET = "et2026031219420417";

/** ELSTER erwartet die Steuernummer als 13 Ziffern. */
function stnrDigits(value: string): string {
  return value.replaceAll(/\D/g, "");
}

interface Props {
  jahr: number;
  zeilen: Record<Anlage, readonly Erklaerungszeile[]>;
  stammfelder: readonly Stammfeld[];
  meldungen: readonly Pruefmeldung[];
}

export function ErklaerungView({ jahr, zeilen, stammfelder, meldungen }: Props) {
  const [reiter, setReiter] = useState<Reiter>("haupt");
  const [steuernummer, setSteuernummer] = useState("");
  /** Steuernummer, mit der zuletzt geprüft wurde. Leer heißt: Beim Laden fehlte sie. */
  const [geprueft, setGeprueft] = useState("");
  const [laeuft, setLaeuft] = useState(false);
  const [uebermittelt, setUebermittelt] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stnrInput = useRef<HTMLInputElement>(null);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const stnrOk = stnrDigits(geprueft).length === 13;
  const geaendert = stnrDigits(steuernummer) !== stnrDigits(geprueft);
  const offen = meldungen.filter((meldung) => (meldung.id === "p-stnr" ? !stnrOk : true));
  const fehler = offen.filter((meldung) => meldung.schweregrad === "fehler").length;
  const hinweise = offen.length - fehler;
  const bereit = fehler === 0 && !geaendert && !laeuft;

  function pruefen() {
    setLaeuft(true);
    const value = steuernummer;
    timer.current = setTimeout(() => {
      setGeprueft(value);
      setLaeuft(false);
    }, 900);
  }

  function zumFeld(meldung: Pruefmeldung) {
    setReiter(meldung.ziel);
    if (meldung.id === "p-stnr") requestAnimationFrame(() => stnrInput.current?.focus());
  }

  return (
    <div className="flex flex-col gap-6">
      <ScreenHeader
        title={`Erklärung ${jahr}`}
        subtitle="So geht sie an ELSTER. Jede Zeile zeigt ihr Feld und woher der Wert stammt."
      />

      <div className="grid gap-6 lg:grid-cols-12 lg:items-start">
        <Tabs
          value={reiter}
          onValueChange={(value) => setReiter(value as Reiter)}
          className="min-w-0 gap-4 lg:col-span-8"
        >
          <TabsList className="h-11! w-full sm:w-fit">
            {REITER.map((eintrag) => (
              <TabsTrigger
                key={eintrag.value}
                value={eintrag.value}
                aria-label={eintrag.label}
                className="px-3 sm:px-4"
              >
                <span className="sm:hidden">{eintrag.short}</span>
                <span className="hidden sm:inline">{eintrag.label}</span>
              </TabsTrigger>
            ))}
          </TabsList>

          <TabsContent value="haupt" className="flex flex-col gap-6 text-base">
            <Surface aria-labelledby="stnr-titel">
              <SurfaceTitle id="stnr-titel">Steuernummer</SurfaceTitle>
              <div className="mt-4 flex max-w-md flex-col gap-2">
                <Label htmlFor={STNR_ID}>Steuernummer im ELSTER-Format</Label>
                <Input
                  ref={stnrInput}
                  id={STNR_ID}
                  value={steuernummer}
                  onChange={(event) => setSteuernummer(event.target.value)}
                  inputMode="numeric"
                  autoComplete="off"
                  maxLength={17}
                  disabled={uebermittelt}
                  aria-invalid={!stnrOk && !geaendert}
                  aria-describedby="stnr-hilfe"
                  className="h-11 font-mono text-base tracking-wide tabular-nums md:text-base"
                />
                <p id="stnr-hilfe" className="text-sm leading-relaxed text-muted-foreground">
                  {stnrOk || geaendert
                    ? "13 Ziffern. Du trägst sie selbst ein, das Modell erfährt nur, ob das Feld gefüllt ist."
                    : "Die Steuernummer fehlt oder hat keine 13 Ziffern. Du findest sie auf deinem letzten Steuerbescheid."}
                </p>
              </div>
            </Surface>

            <div className="rounded-lg border bg-card">
              <Table className="text-base">
                <caption className="sr-only">Persönliche Angaben, die nur du siehst</caption>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead className="hidden pl-4 font-semibold text-muted-foreground sm:table-cell sm:pl-5">
                      Feld
                    </TableHead>
                    <TableHead className="pl-4 font-semibold text-muted-foreground sm:pl-2">Angabe</TableHead>
                    <TableHead className="pr-4 text-right font-semibold text-muted-foreground sm:pr-5">
                      Bei dir gespeichert
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {stammfelder.map((feld) => (
                    <TableRow key={feld.feld} className="hover:bg-transparent">
                      <TableCell className="hidden py-3.5 pl-4 sm:table-cell sm:pl-5">
                        <FieldCode code={feld.feld} />
                      </TableCell>
                      <TableCell className="py-3.5 pl-4 font-medium whitespace-normal sm:pl-2">{feld.titel}</TableCell>
                      <TableCell className="pr-4 text-right font-mono text-sm font-medium whitespace-normal sm:pr-5">
                        {feld.anzeige ?? "Fehlt"}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              <p className="flex items-start gap-2.5 border-t px-4 py-3.5 text-sm leading-relaxed text-muted-foreground sm:px-5">
                <LockKeyhole aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-accent" />
                Diese Angaben bleiben in der Web-App. Im Chat sieht das Modell nur „gefüllt“ oder „fehlt“.
              </p>
            </div>
          </TabsContent>

          {ANLAGEN_REITER.map((anlage) => (
            <TabsContent key={anlage} value={anlage} className="text-base">
              <div className="rounded-lg border bg-card">
                <Table className="text-base">
                  <caption className="sr-only">Zeilen der Anlage {anlage}</caption>
                  <TableHeader>
                    <TableRow className="hover:bg-transparent">
                      <TableHead className="hidden pl-4 font-semibold text-muted-foreground sm:table-cell sm:pl-5">
                        Feld
                      </TableHead>
                      <TableHead className="pl-4 font-semibold text-muted-foreground sm:pl-2">Bezeichnung</TableHead>
                      <TableHead className="hidden font-semibold text-muted-foreground md:table-cell">
                        Herkunft
                      </TableHead>
                      <TableHead className="pr-4 text-right font-semibold text-muted-foreground sm:pr-5">
                        Wert
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {zeilen[anlage].map((zeile) => (
                      <TableRow key={zeile.feld}>
                        <TableCell className="hidden py-3.5 pl-4 sm:table-cell sm:pl-5">
                          <FieldCode code={zeile.feld} />
                        </TableCell>
                        <TableCell className="py-3.5 pl-4 font-medium whitespace-normal sm:pl-2">
                          {zeile.titel}
                          <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 md:hidden">
                            <FieldCode code={zeile.feld} className="sm:hidden" />
                            <HerkunftMark herkunft={zeile.herkunft} />
                          </span>
                        </TableCell>
                        <TableCell className="hidden md:table-cell">
                          <span className="flex flex-wrap items-center gap-x-2">
                            <HerkunftMark herkunft={zeile.herkunft} />
                            {zeile.belege > 0 ? (
                              <span className="text-sm text-muted-foreground">
                                {plural(zeile.belege, "Beleg", "Belege")}
                              </span>
                            ) : null}
                          </span>
                        </TableCell>
                        <TableCell className="pr-4 text-right align-top font-mono font-medium tabular-nums sm:pr-5 md:align-middle">
                          {zeile.wert}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </TabsContent>
          ))}
        </Tabs>

        <Surface aria-labelledby="pruefung-titel" className="min-w-0 lg:sticky lg:top-24 lg:col-span-4">
          <SurfaceTitle id="pruefung-titel">ELSTER-Prüfung</SurfaceTitle>

          {uebermittelt ? (
            <div className="mt-4 flex flex-col gap-4">
              <div className="flex items-start gap-3 rounded-md bg-success-subtle p-3.5 text-success">
                <Check aria-hidden="true" className="mt-0.5 size-5 shrink-0" strokeWidth={2.5} />
                <div>
                  <p role="status" className="font-semibold">
                    An ELSTER übermittelt
                  </p>
                  <p className="mt-1 text-sm">In der Demo wurde nichts gesendet.</p>
                </div>
              </div>
              <dl className="text-sm">
                <dt className="text-muted-foreground">Transferticket</dt>
                <dd className="mt-1 font-mono font-medium break-all">{TRANSFERTICKET}</dd>
              </dl>
            </div>
          ) : (
            <>
              <p role="status" className="mt-1.5 text-muted-foreground">
                {laeuft
                  ? "ERiC prüft die Erklärung feldgenau."
                  : geaendert
                    ? "Geändert seit der letzten Prüfung."
                    : `${fehler === 0 ? "Keine Fehler" : plural(fehler, "Fehler", "Fehler")}, ${plural(hinweise, "Hinweis", "Hinweise")}.`}
              </p>

              <ul className={cn("mt-4 flex flex-col transition-opacity", laeuft ? "opacity-50" : null)}>
                {offen.map((meldung) => {
                  const istFehler = meldung.schweregrad === "fehler";
                  const Icon = istFehler ? CircleAlert : Info;
                  return (
                    <li key={meldung.id} className="flex gap-3 border-t py-3.5">
                      <Icon
                        aria-hidden="true"
                        className={cn("mt-0.5 size-5 shrink-0", istFehler ? "text-destructive-strong" : "text-warning")}
                      />
                      <div className="min-w-0">
                        <p className="leading-snug font-semibold">
                          <span className="sr-only">{istFehler ? "Fehler: " : "Hinweis: "}</span>
                          {meldung.titel}
                        </p>
                        <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{meldung.text}</p>
                        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5">
                          <FieldCode code={meldung.feld} />
                          {meldung.href ? (
                            <Link
                              href={meldung.href}
                              className="rounded-sm text-sm font-semibold text-accent hover:underline"
                            >
                              Zu den Belegen
                            </Link>
                          ) : (
                            <button
                              type="button"
                              onClick={() => zumFeld(meldung)}
                              className="rounded-sm text-sm font-semibold text-accent hover:underline"
                            >
                              {meldung.ziel === "haupt" ? "Zum Hauptvordruck" : `Zur Anlage ${meldung.ziel}`}
                            </button>
                          )}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>

              <div className="flex flex-col gap-2.5 border-t pt-4">
                <Button variant="outline" size="xl" onClick={pruefen} disabled={laeuft}>
                  {laeuft ? (
                    <LoaderCircle aria-hidden="true" data-icon="inline-start" className="animate-spin" />
                  ) : null}
                  {laeuft ? "Prüfung läuft" : "Erneut prüfen"}
                </Button>
                <AlertDialog>
                  <AlertDialogTrigger asChild>
                    <Button variant="accent" size="xl" disabled={!bereit} aria-describedby="abgabe-hinweis">
                      <Send aria-hidden="true" data-icon="inline-start" />
                      An ELSTER übermitteln
                    </Button>
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle className="text-lg leading-snug font-semibold">
                        Erklärung {jahr} an ELSTER übermitteln?
                      </AlertDialogTitle>
                      <AlertDialogDescription>
                        Die Übermittlung lässt sich nicht zurücknehmen. Danach kannst du nur noch eine berichtigte
                        Erklärung abgeben.
                      </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel size="xl">Abbrechen</AlertDialogCancel>
                      <AlertDialogAction variant="accent" size="xl" onClick={() => setUebermittelt(true)}>
                        Übermitteln
                      </AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
                <p id="abgabe-hinweis" className="text-sm leading-relaxed text-muted-foreground">
                  {bereit
                    ? "Bereit. Hinweise halten die Übermittlung nicht auf."
                    : geaendert
                      ? "Prüfe erneut, bevor du übermittelst."
                      : "Erst möglich, wenn kein Fehler mehr offen ist."}
                </p>
              </div>
            </>
          )}
        </Surface>
      </div>
    </div>
  );
}
