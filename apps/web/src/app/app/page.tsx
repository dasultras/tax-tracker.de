import { amountTone, dashboardState, deadlineTone, openEntries } from "@/components/app/dashboard-state";
import { DashboardWorkbench } from "@/components/app/dashboard-workbench";
import { profileApi } from "@/components/app/profile-data";
import { ScreenHeader, Surface, SurfaceTitle } from "@/components/app/screen";
import {
  currentEricErrors,
  elsterErrorsFromValidation,
  loadTaxValidation,
  loadTaxYear,
  requestTaxYear,
} from "@/components/app/tax-year-data";
import { YearAngabenForm } from "@/components/app/year-angaben-form";
import { TransmittedNotice } from "@/components/app/tax-year";
import { Amount, FreigrenzeMark } from "@/components/data-marks";
import { Badge } from "@/components/ui/badge";
import { api, getMe } from "@/lib/api";
import { filingTypeLabel, formatDate, plural } from "@/lib/format";
import type { Metadata } from "next";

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
  searchParams: Promise<{ jahr?: string | string[]; feld?: string | string[] }>;
}) {
  const params = await searchParams;
  const jahr = await requestTaxYear(params.jahr);
  const [year, validation, documents, profile, me] = await Promise.all([
    loadTaxYear(jahr),
    loadTaxValidation(jahr),
    api.api.v1.documents.get().catch(() => null),
    profileApi.get().catch(() => null),
    getMe(),
  ]);

  const summary = year?.summary;
  const veranlagung = summary?.veranlagung;
  const daysLeft = veranlagung ? daysUntilTaxDeadline(veranlagung.frist, new Date()) : 0;
  const state = dashboardState(
    jahr,
    year?.status ?? "entwurf",
    summary,
    validation?.hasProfile ?? false,
    !!validation?.serverMeldungen.fehler.length || currentEricErrors(validation).length > 0,
  );
  const { locked } = state;
  const entries = openEntries(year?.entries ?? []);
  const elsterErrors = elsterErrorsFromValidation(validation, (ref) => ("angabe" in ref ? ref.angabe : undefined));

  return (
    <div className="flex flex-col gap-6">
      <ScreenHeader
        title={`Steuerjahr ${jahr}`}
        subtitle={
          year
            ? plural(year.summary.entryCount, "erfasster Eintrag", "erfasste Einträge")
            : "Du hast für dieses Jahr noch keine Einträge erfasst."
        }
      />

      {locked ? <TransmittedNotice /> : null}

      <DashboardWorkbench
        key={jahr}
        jahr={jahr}
        state={state}
        entries={entries}
        documents={entries.length ? (documents?.data?.documents ?? null) : null}
        staetten={profile?.data?.profile?.staetten.map(({ id, label }) => ({ id, label })) ?? []}
        ericNoticeAcknowledged={me.ericNoticeAcknowledged}
        werbungskosten={summary?.werbungskostenCent ?? 0}
        positions={summary?.werbungskostenCount ?? 0}
        gross={summary?.bruttoCent ?? 0}
        certificates={summary?.lstbCount ?? 0}
      />

      <div className="grid items-start gap-6 md:grid-cols-2">
        {summary && veranlagung ? (
          <div className="grid min-w-0 gap-6">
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
                  <span className={deadlineTone(daysLeft, veranlagung.art === "pflicht")}>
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
              {veranlagung.gruende.length ? (
                <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-muted-foreground">
                  {veranlagung.gruende.map(({ code, text, norm }) => (
                    <li key={code}>
                      {text} ({norm})
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-sm text-muted-foreground">
                  Aus deinen erfassten Angaben ergibt sich keine Abgabepflicht.
                </p>
              )}
            </Surface>

            {summary.kap.eintraege > 0 || summary.so.eintraege > 0 ? (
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
                        <Amount
                          value={summary.kap.ertraegeCent / 100}
                          className={amountTone(summary.kap.ertraegeCent)}
                        />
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
                          <Amount
                            value={summary.so.veraeusserungen.gewinnCent / 100}
                            className={amountTone(
                              summary.so.veraeusserungen.gewinnCent,
                              summary.so.veraeusserungen.steuerpflichtigCent,
                            )}
                          />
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
                          <Amount
                            value={summary.so.leistungen.einkuenfteCent / 100}
                            className={amountTone(
                              summary.so.leistungen.einkuenfteCent,
                              summary.so.leistungen.steuerpflichtigCent,
                            )}
                          />
                        </dd>
                      </div>
                    </>
                  ) : null}
                </dl>
              </Surface>
            ) : null}
          </div>
        ) : null}
        <Surface aria-labelledby="jahresangaben-titel" className={!year ? "md:col-span-2" : undefined}>
          <SurfaceTitle id="jahresangaben-titel">Jahresangaben</SurfaceTitle>
          {year ? (
            <YearAngabenForm
              key={jahr}
              jahr={jahr}
              angaben={year.angaben}
              locked={locked}
              elsterErrors={elsterErrors}
              focus={typeof params.feld === "string" ? params.feld : undefined}
            />
          ) : (
            <p className="mt-2 text-sm text-muted-foreground">
              Du kannst die Jahresangaben bearbeiten, sobald du deinen ersten Eintrag erfasst hast.
            </p>
          )}
        </Surface>
      </div>
    </div>
  );
}
