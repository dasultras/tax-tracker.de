import { RESOURCE_MIME_TYPE } from "@modelcontextprotocol/ext-apps/server";
import { type McpServer, ResourceTemplate } from "@modelcontextprotocol/server";
import type { Entry } from "@tax-tracker/shared/contracts/entry";
import { staetteKiName } from "@tax-tracker/shared/contracts/profile";
import { JAHRESWERTE, type SupportedTaxYear } from "@tax-tracker/shared/steuer/jahreswerte";
import { kalenderTage } from "@tax-tracker/shared/steuer/kalender";
import Holidays from "date-holidays";
import { database } from "../db";
import { publicOrigin, uploadEndpoint } from "../services/document-uploads";
import { kalenderSummeFuer, getKalenderUebersicht } from "../services/kalender";
import { readProfile } from "../services/profile";
import {
  assertTaxYearWritable,
  ConflictError,
  entryAmountCent,
  findTaxYear,
  type YearReader,
} from "../services/tax-years";
import { buildCards } from "./bundle";

declare const BAKED_CARDS: string | undefined;
const html = (typeof BAKED_CARDS === "string" ? BAKED_CARDS : await buildCards()).replace(
  "__UPLOAD_ENDPOINT__",
  uploadEndpoint,
);
const template = "ui://tax-tracker/{hash}.html";
export const cardUi = { resourceUri: template.replace("{hash}", Bun.hash(html).toString(16)) };

export function registerCards(server: McpServer) {
  const ui = {
    csp: { connectDomains: [publicOrigin], resourceDomains: [], frameDomains: [], baseUriDomains: [] },
    prefersBorder: false,
  };
  const metadata = { mimeType: RESOURCE_MIME_TYPE, _meta: { ui } };
  const name = "tax-cards";
  server.registerResource(
    name,
    new ResourceTemplate(template, {
      list: () => ({ resources: [{ name, uri: cardUi.resourceUri, ...metadata }] }),
    }),
    metadata,
    (uri) => ({
      contents: [{ uri: uri.href, text: html, ...metadata }],
    }),
  );
}

export function cardWritable(db: YearReader, yearId: string | undefined, canWrite: boolean) {
  if (!yearId || !canWrite) return canWrite;
  try {
    assertTaxYearWritable(db, yearId);
    return true;
  } catch (error) {
    if (!(error instanceof ConflictError)) throw error;
    return false;
  }
}

export function readCalendarCard(db: YearReader, userId: string, jahr: number, monat = 1, canWrite: boolean) {
  const year = findTaxYear(db, userId, jahr);
  const snapshot = readProfile(db, userId, year?.id);
  const calendar = getKalenderUebersicht(db, userId, jahr, snapshot);
  const staetten = snapshot.profile?.staetten ?? [];
  // INVARIANT: regional holidays would reveal the private Bundesland.
  const holidays = new Holidays("DE").getHolidays(jahr).filter((day) => day.type === "public");
  const tage = kalenderTage(jahr, {
    regeln: calendar.regeln,
    ausnahmen: calendar.ausnahmen,
    staetten,
    feiertage: new Set(holidays.map((day) => day.date.slice(0, 10))),
  }).map(({ datum, art, ausnahme_id }) => ({ datum, art, ausnahme_id }));
  return {
    ...calendar,
    _meta: {
      monat,
      canWrite: cardWritable(db, year?.id, canWrite),
      staetten: staetten.map((item, index) => ({ id: item.id, name: staetteKiName(item, index) })),
      tage,
    },
  };
}

export function entryMeta(userId: string, jahr: SupportedTaxYear, entry: Entry, canRead: boolean) {
  if (!canRead) return { canWrite: false };
  const calendar =
    entry.kind === "n.wege" || entry.kind === "n.homeoffice"
      ? kalenderSummeFuer(database, userId, jahr, readProfile(database, userId))
      : { fahrten: {}, strecken: [], homeofficeTage: 0 };
  return { jahr, canWrite: true, amountCent: entryAmountCent(entry, JAHRESWERTE[jahr], calendar) };
}
