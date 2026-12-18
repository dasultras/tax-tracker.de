import type { Entry } from "@tax-tracker/shared/contracts/entry";
import { arbeitsmittelGwg, type SupportedTaxYear } from "@tax-tracker/shared/steuer/jahreswerte";
import type { loadTaxYear } from "./tax-year-data";

type Year = NonNullable<Awaited<ReturnType<typeof loadTaxYear>>>;
export type OpenEntry = Extract<Entry, { kind: "offen" }> & { id: string };

export function openEntries(entries: (Entry & { id: string })[]): OpenEntry[] {
  return entries
    .filter((entry) => entry.kind === "offen")
    .map(({ id, kind, titel, datum, herkunft, via, documentId, idempotencyKey, payload }) => ({
      id,
      kind,
      titel,
      datum,
      herkunft,
      via,
      documentId,
      idempotencyKey,
      payload,
    }));
}

export function asEquipment(jahr: SupportedTaxYear, entry: OpenEntry) {
  const {
    titel,
    datum,
    herkunft,
    via,
    documentId,
    payload: { betrag_cent },
  } = entry;
  if (datum === undefined || betrag_cent === undefined) return null;
  const payload = { betrag_cent, ust_pct: 19, beruflicher_anteil_pct: 100 } as const;
  if (!arbeitsmittelGwg(jahr, undefined, payload).sofort) return null;
  return {
    kind: "n.arbeitsmittel",
    titel,
    datum,
    herkunft,
    via,
    ...(documentId !== undefined && { documentId }),
    payload,
  } satisfies Entry;
}

type Progress = Pick<Year["summary"], "entryCount" | "offenCount" | "lstbCount" | "lohnersatzCent"> & {
  kap: { eintraege: number };
  so: { eintraege: number };
};

export function dashboardState(
  jahr: SupportedTaxYear,
  status: Year["status"],
  summary: Progress | undefined,
  hasProfile: boolean,
  hasErrors: boolean,
) {
  const profile = `/app/profil?jahr=${jahr}`;
  const receipts = `/app/belege?jahr=${jahr}`;
  const declaration = `/app/erklaerung?jahr=${jahr}`;
  const locked = status === "uebermittelt";
  const checked = status === "geprueft" || locked;
  const total = summary?.entryCount ?? 0;
  const open = summary?.offenCount ?? 0;
  const income =
    !!summary &&
    (summary.lstbCount > 0 || summary.kap.eintraege > 0 || summary.so.eintraege > 0 || summary.lohnersatzCent > 0);
  const steps = [
    { label: "Profil", href: profile, done: hasProfile },
    { label: "Einkünfte", href: receipts, done: income },
    { label: "Belege", href: open ? `${receipts}&filter=offen` : receipts, done: total > 0 && !open },
    { label: "Prüfung", href: declaration, done: checked },
    { label: "Abgabe", href: declaration, done: locked },
  ];
  const empty = !checked && total === 0;
  const active = locked ? -1 : checked ? 4 : steps.findIndex((step) => !step.done);

  function nextTask() {
    if (status === "uebermittelt")
      return {
        title: `Erklärung ${jahr} übermittelt`,
        action: "Übermittlungsbeleg ansehen",
        href: declaration,
        description: "Deine Erklärung wurde an das Finanzamt gesendet.",
      };
    if (status === "geprueft")
      return {
        title: "Prüfung bestanden!",
        action: "Vorschau & Abgabe",
        href: declaration,
        description: "Sieh dir deinen Entwurf vor der Abgabe an. Du hast noch nichts gesendet.",
      };
    if (!hasProfile)
      return {
        title: "Fast bereit – noch dein Steuerprofil",
        action: "Steuerprofil vervollständigen",
        href: profile,
        description: "Ergänze deine persönlichen Angaben für die ELSTER-Prüfung.",
      };
    if (empty)
      return {
        title: "Einkünfte erfassen",
        action: "Einkünfte erfassen",
        href: receipts,
      };
    if (hasErrors)
      return {
        title: "Offene Fehler vor der Prüfung",
        action: "Fehler ansehen",
        href: declaration,
        description: "Korrigiere die markierten Angaben in deiner Erklärung.",
      };
    return {
      title: "Alle Belege sortiert!",
      action: "Mit ELSTER prüfen",
      href: declaration,
      validate: true,
      description: "Als Nächstes prüft ELSTER deine Angaben. Die Abgabe bestätigst du separat.",
    };
  }
  return { steps, active, next: nextTask(), locked, empty, total, receipts, declaration, hasProfile };
}

export function amountTone(cent: number, taxableCent = 0) {
  if (cent < 0) return "text-muted-foreground";
  if (cent === 0) return "text-foreground";
  return taxableCent > 0 ? "text-warning" : "text-success";
}

export function deadlineTone(daysLeft: number, mandatory: boolean) {
  if (daysLeft < 0 && mandatory) return "text-destructive-strong";
  if (daysLeft >= 0 && daysLeft <= 30) return "text-warning";
  return "text-muted-foreground";
}
