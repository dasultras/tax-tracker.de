import { SignInSuccess } from "@/components/auth/sign-in-sheet";
import { ScreenHeader, Surface, SurfaceTitle } from "@/components/app/screen";
import { loadFieldValidation, loadTaxYear, requestTaxYear } from "@/components/app/tax-year-data";
import { YearAngabenForm } from "@/components/app/year-angaben-form";
import { TransmittedNotice } from "@/components/app/tax-year";
import { Amount, FreigrenzeMark } from "@/components/data-marks";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { filingTypeLabel, formatDate, plural } from "@/lib/format";
import { getRequestTime } from "@/lib/request-time";
import { defaultAngaben } from "@tax-tracker/shared/contracts/tax-year";
import { JAHRESWERTE } from "@tax-tracker/shared/steuer/jahreswerte";
import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Übersicht" };

const berlinDate = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Europe/Berlin",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

function daysUntilTaxDeadline(frist: string, now: Date): number {
  return Math.round((Date.parse(frist) - Date.parse(berlinDate.format(now))) / 86_400_000);
}

export default async function UebersichtPage({
  searchParams,
}: {
  searchParams: Promise<{ signIn?: string; jahr?: string | string[]; feld?: string | string[] }>;
}) {
  const params = await searchParams;
  const jahr = await requestTaxYear(params.jahr);
  const focus = typeof params.feld === "string" ? params.feld : undefined;
  const [year, { errors, jahrescheck }] = await Promise.all([
    loadTaxYear(jahr),
    loadFieldValidation(jahr, (ref) => ("angabe" in ref ? ref.angabe : undefined)),
  ]);

  const summary = year?.summary;
  const veranlagung = summary?.veranlagung;
  const daysLeft = veranlagung ? daysUntilTaxDeadline(veranlagung.frist, getRequestTime()) : 0;
  const locked = year?.status === "uebermittelt";
  const werbungskosten = summary?.werbungskostenCent ?? 0;
  const pauschbetrag = JAHRESWERTE[jahr].an_pauschbetrag_cent;
  const belegeHref = { pathname: "/app/belege", query: { jahr } };

  return (
    <div className="flex flex-col gap-6">
      {params.signIn === "1" && <SignInSuccess />}
      <ScreenHeader
        title={`Steuerjahr ${jahr}`}
        subtitle={
          year
            ? plural(year.summary.entryCount, "erfasster Eintrag", "erfasste Einträge")
            : "Du hast für dieses Jahr noch keine Einträge erfasst."
        }
      >
        {!year && (
          <Link href="/app/chat" className="text-sm font-medium text-accent underline underline-offset-4">
            Chat verbinden
          </Link>
        )}
      </ScreenHeader>

      {locked ? <TransmittedNotice /> : null}

      {veranlagung ? (
        <Surface aria-labelledby="veranlagung-titel">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <SurfaceTitle id="veranlagung-titel">Veranlagung</SurfaceTitle>
            <Badge variant={veranlagung.art === "pflicht" ? "default" : "outline"}>
              {filingTypeLabel[veranlagung.art]}
            </Badge>
          </div>
          <p className="mt-2 text-sm">
            {veranlagung.art === "pflicht" ? "Reguläre Abgabefrist" : "Antragsfrist"}{" "}
            <time dateTime={veranlagung.frist} className="font-mono tabular-nums">
              {formatDate(veranlagung.frist)}
            </time>
            {locked ? null : (
              <span className="text-muted-foreground">
                {" · "}
                {daysLeft < 0
                  ? veranlagung.art === "pflicht"
                    ? `Seit ${plural(-daysLeft, "Tag", "Tagen")} abgelaufen · Abgabe nachholen (Festsetzungsfrist bis ${formatDate(veranlagung.festsetzungBis)})`
                    : `Seit ${plural(-daysLeft, "Tag", "Tagen")} abgelaufen`
                  : daysLeft === 0
                    ? "Endet heute"
                    : `Noch ${plural(daysLeft, "Tag", "Tage")}`}
              </span>
            )}
          </p>
          {!locked && daysLeft < 0 && veranlagung.art === "pflicht" ? (
            <p className="mt-1 text-sm text-muted-foreground">
              Für eine verspätete Abgabe kann ein Verspätungszuschlag anfallen.
            </p>
          ) : null}
          {veranlagung.gruende.length ? (
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-muted-foreground">
              {veranlagung.gruende.map(({ code, text, norm }) => (
                <li key={code}>
                  {text} ({norm})
                </li>
              ))}
            </ul>
          ) : !locked && veranlagung.hinweis ? (
            <p className="mt-2 text-sm font-medium">
              {veranlagung.hinweis}{" "}
              <Link href={belegeHref} className="text-accent underline underline-offset-4">
                Lohnsteuerbescheinigung erfassen
              </Link>
            </p>
          ) : !locked && (jahrescheck?.kirchensteuer?.ohneAbzug || year?.angaben.antraege.kist_kap) ? (
            <p className="mt-2 text-sm text-muted-foreground">
              Für die Kirchensteuer auf Kapitalerträge kann eine eigene Erklärungspflicht gelten.
            </p>
          ) : (
            <p className="mt-2 text-sm text-muted-foreground">
              Aus deinen erfassten Angaben ergibt sich keine Abgabepflicht.
            </p>
          )}
        </Surface>
      ) : null}

      <div className="grid items-start gap-6 lg:grid-cols-[3fr_2fr]">
        <Surface aria-labelledby="anlage-n-titel">
          <SurfaceTitle id="anlage-n-titel">Anlage N</SurfaceTitle>
          <dl className="mt-2 divide-y">
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-3">
              <dt>
                <p className="font-semibold">Bruttoarbeitslohn</p>
                <p className="mt-0.5 text-sm text-muted-foreground">
                  {plural(summary?.lstbCount ?? 0, "Lohnsteuerbescheinigung", "Lohnsteuerbescheinigungen")}
                </p>
              </dt>
              <dd>
                <Amount value={(summary?.bruttoCent ?? 0) / 100} />
              </dd>
            </div>
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-3">
              <dt>
                <p className="font-semibold">Werbungskosten</p>
                <p className="mt-0.5 text-sm text-muted-foreground">
                  {plural(summary?.werbungskostenCount ?? 0, "Position", "Positionen")} · Vorschau
                </p>
              </dt>
              <dd>
                <Amount value={werbungskosten / 100} />
              </dd>
            </div>
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-3">
              <dt className="text-sm text-muted-foreground">Arbeitnehmer-Pauschbetrag</dt>
              <dd>
                <Amount value={pauschbetrag / 100} />
              </dd>
            </div>
          </dl>
          <p className="border-t pt-3 text-sm text-muted-foreground">
            {jahr >= 2026 &&
            year?.entries.some((entry) => entry.kind === "n.berufsverband" && entry.payload.gewerkschaft) ? (
              "Gewerkschaftsbeiträge zählen zusätzlich zum Pauschbetrag. Für den Vergleich zählen nur die übrigen Werbungskosten."
            ) : werbungskosten === pauschbetrag ? (
              "Die Vorschau entspricht dem Pauschbetrag."
            ) : (
              <>
                Die Vorschau liegt <Amount value={Math.abs(werbungskosten - pauschbetrag) / 100} />{" "}
                {werbungskosten > pauschbetrag ? "über" : "unter"} dem Pauschbetrag.
              </>
            )}
          </p>
        </Surface>

        <Surface aria-labelledby="jahresangaben-titel">
          <YearAngabenForm
            key={`${jahr}-${focus ?? ""}`}
            jahr={jahr}
            angaben={year?.angaben ?? defaultAngaben}
            locked={locked}
            elsterErrors={errors}
            check={jahrescheck}
            focus={focus}
          />
        </Surface>
      </div>

      {summary && (summary.kap.eintraege > 0 || summary.so.eintraege > 0) ? (
        <Surface aria-labelledby="kap-so-titel">
          <SurfaceTitle id="kap-so-titel">Kapitalerträge und Krypto</SurfaceTitle>
          <dl className="mt-2 divide-y">
            {summary.kap.eintraege > 0 ? (
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-3">
                <dt>
                  <p className="font-semibold">Kapitalerträge</p>
                  <p className="mt-0.5 text-sm text-muted-foreground">
                    Anlage KAP · {plural(summary.kap.eintraege, "Eintrag", "Einträge")}
                  </p>
                </dt>
                <dd>
                  <Amount value={summary.kap.ertraegeCent / 100} />
                </dd>
              </div>
            ) : null}
            {summary.so.eintraege > 0 ? (
              <>
                <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-3">
                  <dt>
                    <p className="font-semibold">Krypto-Verkäufe</p>
                    <FreigrenzeMark
                      cent={summary.so.veraeusserungen.gewinnCent}
                      freigrenzeCent={summary.so.veraeusserungen.freigrenzeCent}
                      steuerpflichtigCent={summary.so.veraeusserungen.steuerpflichtigCent}
                    />
                  </dt>
                  <dd>
                    <Amount value={summary.so.veraeusserungen.gewinnCent / 100} />
                  </dd>
                </div>
                <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-3">
                  <dt>
                    <p className="font-semibold">Staking, Lending, Airdrops</p>
                    <FreigrenzeMark
                      cent={summary.so.leistungen.einkuenfteCent}
                      freigrenzeCent={summary.so.leistungen.freigrenzeCent}
                      steuerpflichtigCent={summary.so.leistungen.steuerpflichtigCent}
                    />
                  </dt>
                  <dd>
                    <Amount value={summary.so.leistungen.einkuenfteCent / 100} />
                  </dd>
                </div>
              </>
            ) : null}
          </dl>
        </Surface>
      ) : null}

      <Surface aria-labelledby="offene-eintraege">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <SurfaceTitle id="offene-eintraege">Belege und Erklärung</SurfaceTitle>
            <Link
              href={{ pathname: belegeHref.pathname, query: { jahr, filter: "offen" } }}
              className="mt-1 inline-block text-sm text-accent hover:underline"
            >
              {plural(summary?.offenCount ?? 0, "Eintrag ohne Zuordnung", "Einträge ohne Zuordnung")}
            </Link>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="accent">
              <Link href={belegeHref}>Belege ansehen</Link>
            </Button>
            <Button asChild variant="outline">
              <Link href={{ pathname: "/app/erklaerung", query: { jahr } }}>Zur Erklärung</Link>
            </Button>
          </div>
        </div>
      </Surface>
    </div>
  );
}
