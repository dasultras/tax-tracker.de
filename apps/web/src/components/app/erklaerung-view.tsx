"use client";

import type { Certificate } from "@tax-tracker/shared/contracts/certificate";
import type { TaxRef } from "@tax-tracker/shared/steuer/berechne";
import type { SupportedTaxYear } from "@tax-tracker/shared/steuer/jahreswerte";
import { ArrowUpRight, CheckCircle2, Download, FileText, RefreshCw } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { toast } from "sonner";
import { ElsterSubmission, TransmissionReceipt } from "@/components/app/elster-submission";
import { PdfViewer } from "@/components/app/pdf-viewer";
import { ScreenHeader, Surface, SurfaceTitle } from "@/components/app/screen";
import { TransmittedNotice } from "@/components/app/tax-year";
import { UnconfirmedTransmission } from "@/components/app/unconfirmed-transmission";
import { FreigrenzeMark } from "@/components/data-marks";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { getBrowserApi, hasMessage } from "@/lib/api-client";
import { filingTypeLabel, formatDate, formatEuro, plural } from "@/lib/format";
import { timestampFormat } from "@/lib/timestamp";

type YearApi = ReturnType<ReturnType<typeof getBrowserApi>["api"]["v1"]["years"]>;
export type Validation = NonNullable<Awaited<ReturnType<YearApi["validation"]["get"]>>["data"]>;

const STATUS = { entwurf: "Entwurf", geprueft: "Geprüft", uebermittelt: "Übermittelt" } as const;
const KOSTEN = {
  wegeCent: "Wege zur Arbeit",
  homeofficeCent: "Homeoffice",
  arbeitsmittelCent: "Arbeitsmittel",
  berufsverbandCent: "Berufsverbände",
  fortbildungCent: "Fortbildung",
  reisenCent: "Reisekosten",
  verpflegungCent: "Verpflegung",
  sonstigeCent: "Weitere Werbungskosten",
} as const;

function AmountRow({ label, cent }: { label: ReactNode; cent: number }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-2">
      <dt className="min-w-0">{label}</dt>
      <dd className="shrink-0 text-right font-mono tabular-nums">{formatEuro(cent / 100)}</dd>
    </div>
  );
}

function CorrectionLink({
  refTarget,
  jahr,
  entryLinks,
}: {
  refTarget: TaxRef | null;
  jahr: SupportedTaxYear;
  entryLinks: Validation["entryLinks"];
}) {
  if (!refTarget) return null;
  if ("profile" in refTarget)
    return (
      <Link
        className="underline underline-offset-4"
        href={{ pathname: "/app/profil", query: { jahr, feld: refTarget.profile } }}
      >
        Zum Profil
      </Link>
    );
  if ("angabe" in refTarget) {
    return (
      <Link
        className="underline underline-offset-4"
        href={{ pathname: "/app", query: { jahr, feld: refTarget.angabe } }}
      >
        Zu den Jahresangaben
      </Link>
    );
  }

  const links = new Set<string>();
  for (const id of refTarget.entryIds) {
    const entry = entryLinks[id];
    if (entry) links.add(`/app/belege?jahr=${entry.jahr}&filter=${encodeURIComponent(entry.kind)}#entry-${id}`);
  }
  if (links.size === 0) links.add(`/app/belege?jahr=${jahr}`);
  return [...links].map((href, index) => (
    <Link key={href} href={href} className="underline underline-offset-4">
      {links.size === 1 ? "Zu den Belegen" : `Zu den Belegen (${index + 1})`}
    </Link>
  ));
}

const PREVIEW_FAILED = "Die PDF-Vorschau konnte nicht geladen werden. Versuch es erneut.";

function PdfPreview({ jahr, blocked }: { jahr: SupportedTaxYear; blocked: string | null }) {
  const requestRef = useRef<AbortController>(null);
  const [pdfUrl, setPdfUrl] = useState<string>();
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    if (pdfUrl) return () => URL.revokeObjectURL(pdfUrl);
  }, [pdfUrl]);

  useEffect(() => () => requestRef.current?.abort(), []);

  function load() {
    requestRef.current?.abort();
    const controller = new AbortController();
    requestRef.current = controller;
    startTransition(async () => {
      setError(undefined);
      try {
        const response = await fetch(`/api/v1/years/${jahr}/preview.pdf`, {
          cache: "no-store",
          signal: controller.signal,
        });
        if (!response.ok || response.headers.get("content-type") !== "application/pdf") {
          const body: unknown = await response.json().catch(() => null);
          if (controller.signal.aborted) return;
          setPdfUrl(undefined);
          setError(hasMessage(body) ? body.message : PREVIEW_FAILED);
          return;
        }
        const pdf = await response.blob();
        if (!controller.signal.aborted) setPdfUrl(URL.createObjectURL(pdf));
      } catch {
        if (controller.signal.aborted) return;
        setPdfUrl(undefined);
        setError(PREVIEW_FAILED);
      }
    });
  }

  return (
    <Surface aria-labelledby="pdf-heading">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <SurfaceTitle id="pdf-heading">PDF-Vorschau</SurfaceTitle>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={load} disabled={pending || blocked !== null}>
            {pdfUrl ? <RefreshCw aria-hidden="true" /> : <FileText aria-hidden="true" />}
            {pending ? "PDF wird erstellt …" : pdfUrl ? "Vorschau neu laden" : "PDF-Vorschau anzeigen"}
          </Button>
          {pdfUrl && !blocked && (
            <Button asChild variant="ghost">
              <a href={pdfUrl} download={`tax-tracker-vorschau-${jahr}.pdf`}>
                <Download aria-hidden="true" />
                Herunterladen
              </a>
            </Button>
          )}
        </div>
      </div>
      {blocked ? <p className="mt-3 text-sm text-muted-foreground">{blocked}</p> : null}
      {error ? (
        <p role="alert" className="mt-3 text-sm text-foreground">
          {error}
        </p>
      ) : null}
      {pdfUrl && !blocked ? (
        <PdfViewer
          key={pdfUrl}
          label={`PDF-Vorschau der Steuererklärung ${jahr}`}
          src={pdfUrl}
          className="mt-4 h-[min(72vh,48rem)] min-h-72 w-full rounded-md border bg-muted"
        />
      ) : null}
    </Surface>
  );
}

export function ErklaerungView({
  jahr,
  data,
  certificates,
  name,
  finanzamt,
  ericNotice,
}: {
  jahr: SupportedTaxYear;
  data: Validation;
  certificates: Certificate[];
  name: string;
  finanzamt?: string;
  ericNotice: ReactNode;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const {
    status,
    submission,
    serverMeldungen,
    vorschau,
    hasProfile,
    transmission,
    testTransmission,
    unconfirmedTransmission,
    eingabenSha256,
  } = data;
  const locked = status === "uebermittelt";
  const noticeRequired = ericNotice ? "Bestätige zuerst die ELSTER-Datenschutzhinweise." : null;
  const { sa, vor, lohnersatzCent, veranlagung } = vorschau;
  const ericMeldungen = submission?.stale ? [] : (submission?.meldungen ?? []);
  const messages = [
    ...serverMeldungen.fehler.map((message) => ({ ...message, art: "fehler" })),
    ...serverMeldungen.hinweise.map((message) => ({ ...message, art: "hinweis" })),
    ...ericMeldungen,
  ];
  const meldungen = [
    ...new Map(
      messages.map((message) => [JSON.stringify([message.art, message.text, message.ref]), message]),
    ).entries(),
  ];
  const hasErrors = messages.some(({ art }) => art === "fehler");
  const offenCount = serverMeldungen.hinweise.filter(({ code }) => code === "offen").length;
  const hinweisCount = meldungen.filter(([, { art }]) => art === "hinweis").length - offenCount;

  function validate() {
    startTransition(async () => {
      try {
        const { data: result, error } = await getBrowserApi().api.v1.years({ jahr }).validate.post();
        if (!result) {
          const value = error?.value;
          toast.error(hasMessage(value) ? value.message : "Die Prüfung konnte nicht abgeschlossen werden.");
          return;
        }
        if (result.submission.stale) toast.info("Die Angaben wurden während der Prüfung geändert. Prüfe erneut.");
        else if (result.valid) toast.success("ELSTER-Prüfung abgeschlossen.");
        else toast.error("Die Prüfung hat offene Fehler gefunden.");
        router.refresh();
      } catch {
        toast.error("Die Prüfung konnte nicht abgeschlossen werden. Versuch es erneut.");
      }
    });
  }

  return (
    <div className="flex flex-col gap-6">
      <ScreenHeader title={`Erklärung ${jahr}`} subtitle="ESt 1 A und Anlagen prüfen und als PDF ansehen." />
      {locked ? <TransmittedNotice /> : null}
      {ericNotice}

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(19rem,0.85fr)]">
        <Surface aria-labelledby="anlage-heading">
          <SurfaceTitle id="anlage-heading">Anlage N</SurfaceTitle>
          <dl className="mt-3 divide-y text-sm">
            <AmountRow label="Bruttoarbeitslohn" cent={vorschau.lohn.bruttoCent} />
            <AmountRow label="Einbehaltene Lohnsteuer" cent={vorschau.lohn.lohnsteuerCent} />
            {vorschau.lohn.soliCent ? <AmountRow label="Solidaritätszuschlag" cent={vorschau.lohn.soliCent} /> : null}
            {vorschau.lohn.kistCent ? <AmountRow label="Kirchensteuer" cent={vorschau.lohn.kistCent} /> : null}
          </dl>
          <h3 className="mt-5 font-semibold">Werbungskosten</h3>
          <dl className="mt-1 divide-y text-sm">
            {(Object.keys(KOSTEN) as (keyof typeof KOSTEN)[]).map((key) =>
              vorschau.werbungskosten[key] !== 0 ? (
                <AmountRow
                  key={key}
                  label={
                    jahr >= 2026 && key === "berufsverbandCent" ? "Berufsverbände und Gewerkschaften" : KOSTEN[key]
                  }
                  cent={vorschau.werbungskosten[key]}
                />
              ) : null,
            )}
            <AmountRow label={<strong>Werbungskosten gesamt</strong>} cent={vorschau.werbungskostenCent} />
            <AmountRow label="Arbeitnehmer-Pauschbetrag" cent={vorschau.pauschbetragCent} />
            {vorschau.ueberPauschbetragCent > 0 ? (
              <AmountRow
                label={jahr >= 2026 ? "Zusätzlich zum Pauschbetrag" : "Über dem Pauschbetrag"}
                cent={vorschau.ueberPauschbetragCent}
              />
            ) : null}
          </dl>
          {vorschau.mobilitaetspraemie.antrag ? (
            <p className="mt-4 border-t pt-4 text-sm text-muted-foreground">
              Der Antrag auf Mobilitätsprämie ist enthalten.
              {vorschau.mobilitaetspraemie.maximalCent > 0
                ? ` Je nach zu versteuerndem Einkommen sind bis zu ${formatEuro(vorschau.mobilitaetspraemie.maximalCent / 100)} möglich.`
                : null}
            </p>
          ) : null}
        </Surface>

        <Surface aria-labelledby="validation-heading">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <SurfaceTitle id="validation-heading">ELSTER-Prüfung</SurfaceTitle>
            <Badge variant={status === "entwurf" ? "outline" : "secondary"}>{STATUS[status]}</Badge>
          </div>
          {!hasProfile ? (
            <p className="mt-3 text-sm text-muted-foreground">
              Vervollständige zuerst dein{" "}
              <Link href="/app/profil" className="text-foreground underline underline-offset-4">
                Steuerprofil
              </Link>
              .
            </p>
          ) : null}
          {!locked && submission?.stale ? (
            <p className="mt-3 text-sm text-muted-foreground">Die letzte ELSTER-Prüfung ist nicht mehr aktuell.</p>
          ) : null}
          <Button
            className="mt-4"
            onClick={validate}
            disabled={Boolean(noticeRequired) || !hasProfile || pending || locked}
          >
            <CheckCircle2 aria-hidden="true" />
            {pending ? "ELSTER prüft …" : "Jetzt mit ELSTER prüfen"}
          </Button>
          {meldungen.length ? (
            <ul className="mt-4 divide-y border-t text-sm">
              {meldungen.map(([key, meldung]) => (
                <li key={key} className="space-y-1.5 py-3">
                  <p className="font-semibold">{meldung.art === "fehler" ? "Fehler" : "Hinweis"}</p>
                  <p className="wrap-break-word">{meldung.text}</p>
                  <div className="flex flex-wrap gap-x-3 gap-y-1 text-accent">
                    {"code" in meldung && meldung.code === "kalender-ohne-abwesenheit" ? (
                      <Link className="underline underline-offset-4" href={`/app/kalender?jahr=${jahr}`}>
                        Zum Kalender
                      </Link>
                    ) : (
                      <CorrectionLink refTarget={meldung.ref} jahr={jahr} entryLinks={data.entryLinks} />
                    )}
                  </div>
                </li>
              ))}
            </ul>
          ) : status === "geprueft" ? (
            <p className="mt-3 text-sm text-muted-foreground">ELSTER hat keine Fehler gefunden.</p>
          ) : null}
          <Link
            href={`/app?jahr=${jahr}`}
            className="mt-4 inline-flex items-center gap-1 text-sm underline underline-offset-4"
          >
            Angaben im Hauptvordruck <ArrowUpRight className="size-3.5" aria-hidden="true" />
          </Link>
        </Surface>
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-2">
        <Surface aria-labelledby="est1a-heading">
          <SurfaceTitle id="est1a-heading">Hauptvordruck ESt 1 A</SurfaceTitle>
          <dl className="mt-3 divide-y text-sm">
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 py-2">
              <dt>Veranlagungsart</dt>
              <dd>{filingTypeLabel[veranlagung.art]}</dd>
            </div>
            <div className="flex items-baseline justify-between gap-4 py-2">
              <dt>{veranlagung.art === "pflicht" ? "Reguläre Abgabefrist" : "Antragsfrist"}</dt>
              <dd className="font-mono tabular-nums">
                <time dateTime={veranlagung.frist}>{formatDate(veranlagung.frist)}</time>
              </dd>
            </div>
            {veranlagung.art === "pflicht" ? (
              <div className="flex items-baseline justify-between gap-4 py-2">
                <dt>Festsetzungsfrist (Abgabe nachholen bis)</dt>
                <dd className="font-mono tabular-nums">
                  <time dateTime={veranlagung.festsetzungBis}>{formatDate(veranlagung.festsetzungBis)}</time>
                </dd>
              </div>
            ) : null}
            {lohnersatzCent ? <AmountRow label="Einkommensersatzleistungen" cent={lohnersatzCent} /> : null}
          </dl>
          {!locked && veranlagung.hinweis ? <p className="mt-2 text-sm font-medium">{veranlagung.hinweis}</p> : null}
        </Surface>
        {sa.kistGezahltCent || sa.kistErstattetCent || sa.spendenGemeinnuetzigCent || sa.spendenParteiCent ? (
          <Surface aria-labelledby="sa-heading">
            <SurfaceTitle id="sa-heading">Sonderausgaben</SurfaceTitle>
            <dl className="mt-3 divide-y text-sm">
              {sa.kistGezahltCent ? <AmountRow label="Gezahlte Kirchensteuer" cent={sa.kistGezahltCent} /> : null}
              {sa.kistErstattetCent ? <AmountRow label="Erstattete Kirchensteuer" cent={sa.kistErstattetCent} /> : null}
              {sa.spendenGemeinnuetzigCent ? (
                <AmountRow label="Gemeinnützige Spenden" cent={sa.spendenGemeinnuetzigCent} />
              ) : null}
              {sa.spendenParteiCent ? <AmountRow label="Parteispenden" cent={sa.spendenParteiCent} /> : null}
            </dl>
          </Surface>
        ) : null}
        {vor.altersvorsorgeCent || vor.basisKvPvCent || vor.sonstigeVorsorgeCent ? (
          <Surface aria-labelledby="vor-heading">
            <SurfaceTitle id="vor-heading">Vorsorgeaufwand</SurfaceTitle>
            <dl className="mt-3 divide-y text-sm">
              {vor.altersvorsorgeCent ? (
                <AmountRow label="Rentenversicherung, abziehbarer Betrag" cent={vor.altersvorsorgeCent} />
              ) : null}
              <AmountRow label="Basis-Kranken- und Pflegeversicherung" cent={vor.basisKvPvCent} />
              <AmountRow label="Sonstige Vorsorgeaufwendungen" cent={vor.sonstigeVorsorgeCent} />
              <AmountRow
                label={`Sonstiger Abzug bei ${formatEuro(vor.hoechstbetragCent / 100)} Höchstbetrag`}
                cent={vor.abziehbarSonstigeCent}
              />
            </dl>
          </Surface>
        ) : null}
      </div>

      {vorschau.kap.eintraege || vorschau.so.eintraege ? (
        <div className="grid items-start gap-6 lg:grid-cols-2">
          {vorschau.kap.eintraege ? (
            <Surface aria-labelledby="kap-heading">
              <SurfaceTitle id="kap-heading">Anlage KAP</SurfaceTitle>
              <dl className="mt-3 divide-y text-sm">
                <AmountRow label="Kapitalerträge" cent={vorschau.kap.ertraegeCent} />
                {vorschau.kap.verlusteCent ? <AmountRow label="Verluste" cent={vorschau.kap.verlusteCent} /> : null}
                <AmountRow label="Genutzter Sparer-Pauschbetrag" cent={vorschau.kap.sparerPauschbetragCent} />
                <AmountRow label="Einbehaltene Steuern" cent={vorschau.kap.steuerabzugCent} />
                {vorschau.kap.auslSteuerOffenCent ? (
                  <AmountRow label="Anrechenbare ausländische Steuern" cent={vorschau.kap.auslSteuerOffenCent} />
                ) : null}
              </dl>
            </Surface>
          ) : null}
          {vorschau.so.eintraege ? (
            <Surface aria-labelledby="so-heading">
              <SurfaceTitle id="so-heading">Anlage SO</SurfaceTitle>
              <dl className="mt-3 divide-y text-sm">
                <AmountRow
                  label={
                    <>
                      Krypto-Verkäufe (§ 23 EStG)
                      <FreigrenzeMark
                        cent={vorschau.so.veraeusserungen.gewinnCent}
                        freigrenzeCent={vorschau.so.veraeusserungen.freigrenzeCent}
                        steuerpflichtigCent={vorschau.so.veraeusserungen.steuerpflichtigCent}
                      />
                    </>
                  }
                  cent={vorschau.so.veraeusserungen.gewinnCent}
                />
                <AmountRow
                  label={
                    <>
                      Staking, Lending, Airdrops (§ 22 Nr. 3 EStG)
                      <FreigrenzeMark
                        cent={vorschau.so.leistungen.einkuenfteCent}
                        freigrenzeCent={vorschau.so.leistungen.freigrenzeCent}
                        steuerpflichtigCent={vorschau.so.leistungen.steuerpflichtigCent}
                      />
                    </>
                  }
                  cent={vorschau.so.leistungen.einkuenfteCent}
                />
              </dl>
            </Surface>
          ) : null}
        </div>
      ) : null}

      {!locked ? (
        <PdfPreview
          key={`${submission?.id ?? "neu"}:${submission?.stale ?? false}`}
          jahr={jahr}
          blocked={
            noticeRequired ??
            (!hasProfile
              ? "Für die Vorschau brauchst du ein vollständiges Steuerprofil."
              : hasErrors
                ? "Korrigiere zuerst die offenen Fehler."
                : !submission
                  ? "Prüfe die Erklärung zuerst mit ELSTER, bevor du die PDF-Vorschau öffnest."
                  : submission.stale
                    ? "Prüfe die Erklärung erneut mit ELSTER, um die aktuelle PDF-Vorschau zu sehen."
                    : !submission.valid
                      ? "Die letzte ELSTER-Prüfung war nicht erfolgreich. Prüfe die Erklärung erneut."
                      : null)
          }
        />
      ) : null}

      {transmission ? (
        <Surface aria-label="Übermittlungsbeleg" className="border-success/20 bg-success-subtle text-sm">
          <SurfaceTitle className="flex items-center gap-2 text-success">
            <CheckCircle2 aria-hidden="true" className="size-5 shrink-0" />
            Erklärung {jahr} an ELSTER übermittelt
          </SurfaceTitle>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <TransmissionReceipt transmission={transmission} />
          </div>
          <p className="mt-4 border-t border-success/20 pt-3 leading-relaxed">
            Steht dein Bescheid in Mein ELSTER bereit, bekommst du eine E-Mail. Dort kannst du dauerhaft Papierpost
            beantragen.{" "}
            <a
              href="https://www.elster.de/eportal/helpGlobal?themaGlobal=help_diva"
              target="_blank"
              rel="noopener noreferrer"
              className="underline underline-offset-4 hover:text-success"
            >
              ELSTER-Hilfe
            </a>
          </p>
        </Surface>
      ) : unconfirmedTransmission ? (
        <UnconfirmedTransmission jahr={jahr} transmission={unconfirmedTransmission} />
      ) : data.filingBlocked ? (
        <Surface aria-labelledby="submission-heading">
          <SurfaceTitle id="submission-heading">An ELSTER übermitteln</SurfaceTitle>
          <p className="mt-3 text-sm text-muted-foreground">{data.filingBlocked}</p>
        </Surface>
      ) : (
        <ElsterSubmission
          key={eingabenSha256}
          jahr={jahr}
          eingabenSha256={eingabenSha256}
          certificates={certificates}
          testTransmission={testTransmission}
          recheckBeforeSend={data.recheckBeforeSend}
          summary={
            <>
              <dl className="mt-3 divide-y border-y text-left text-foreground">
                <div className="flex flex-wrap items-baseline justify-between gap-x-4 py-2">
                  <dt>Finanzamt</dt>
                  <dd className="wrap-anywhere">{finanzamt}</dd>
                </div>
                <div className="flex flex-wrap items-baseline justify-between gap-x-4 py-2">
                  <dt>Name</dt>
                  <dd className="wrap-anywhere">{name}</dd>
                </div>
                {vorschau.lohn.bruttoCent ? (
                  <AmountRow label="Bruttoarbeitslohn" cent={vorschau.lohn.bruttoCent} />
                ) : null}
                {vorschau.werbungskostenCent ? (
                  <AmountRow label="Werbungskosten" cent={vorschau.werbungskostenCent} />
                ) : null}
                {vorschau.kap.eintraege ? <AmountRow label="Kapitalerträge" cent={vorschau.kap.ertraegeCent} /> : null}
                {vorschau.so.veraeusserungen.gewinnCent ||
                (vorschau.so.eintraege && !vorschau.so.leistungen.einkuenfteCent) ? (
                  <AmountRow label="Krypto-Verkäufe" cent={vorschau.so.veraeusserungen.gewinnCent} />
                ) : null}
                {vorschau.so.leistungen.einkuenfteCent ? (
                  <AmountRow label="Staking, Lending, Airdrops" cent={vorschau.so.leistungen.einkuenfteCent} />
                ) : null}
              </dl>
              {offenCount || hinweisCount ? (
                <ul className="mt-3 space-y-1 text-left text-foreground">
                  {offenCount ? (
                    <li className="font-semibold">
                      {plural(offenCount, "Eintrag ohne Zuordnung geht", "Einträge ohne Zuordnung gehen")} nicht mit
                    </li>
                  ) : null}
                  {hinweisCount ? <li>{plural(hinweisCount, "offener Hinweis", "offene Hinweise")}</li> : null}
                </ul>
              ) : null}
            </>
          }
          blocked={
            noticeRequired ??
            (!hasProfile
              ? "Für die Übermittlung brauchst du ein vollständiges Steuerprofil."
              : hasErrors
                ? "Korrigiere zuerst die offenen Fehler."
                : null)
          }
        />
      )}
      {data.releasedTransmissions.map(({ ticket, createdAt }) => (
        <p key={ticket} className="text-sm text-muted-foreground">
          Der Versuch vom <time dateTime={createdAt}>{timestampFormat.format(new Date(createdAt))} Uhr</time> ist laut
          Finanzamt nicht angekommen. Ticket <span className="font-mono wrap-anywhere">{ticket}</span>
        </p>
      ))}
    </div>
  );
}
