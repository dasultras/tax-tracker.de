import { RESOURCE_MIME_TYPE } from "@modelcontextprotocol/ext-apps/server";
import { type McpServer, ResourceTemplate } from "@modelcontextprotocol/server";
import type { Entry } from "@tax-tracker/shared/contracts/entry";
import type { ProfileStatus } from "@tax-tracker/shared/contracts/profile";
import { JAHRESWERTE, type SupportedTaxYear } from "@tax-tracker/shared/steuer/jahreswerte";
import { kalenderTage } from "@tax-tracker/shared/steuer/kalender";
import Holidays from "date-holidays";
import { database } from "../db";
import { kalenderSummeFuer, type getKalenderUebersicht } from "../services/kalender";
import { readProfile } from "../services/profile";
import { assertTaxYearWritable, ConflictError, entryAmountCent, findTaxYear } from "../services/tax-years";
import { buildCards } from "./bundle";

declare const BAKED_CARDS: string | undefined;
const html = typeof BAKED_CARDS === "string" ? BAKED_CARDS : await buildCards();
const template = "ui://tax-tracker/{hash}.html";
export const cardUi = { resourceUri: template.replace("{hash}", Bun.hash(html).toString(16)) };

export function registerCards(server: McpServer) {
  const ui = {
    csp: { connectDomains: [], resourceDomains: [], frameDomains: [], baseUriDomains: [] },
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

export function calendarMeta(
  userId: string,
  calendar: ReturnType<typeof getKalenderUebersicht>,
  staetten: ProfileStatus["staetten"],
  monat = 1,
  canWrite: boolean,
) {
  const { jahr, regeln, ausnahmen } = calendar;
  const year = findTaxYear(database, userId, jahr);
  if (year && canWrite) {
    try {
      assertTaxYearWritable(database, year.id);
    } catch (error) {
      if (!(error instanceof ConflictError)) throw error;
      canWrite = false;
    }
  }
  // INVARIANT: regional holidays would reveal the private Bundesland.
  const holidays = new Holidays("DE").getHolidays(jahr).filter((day) => day.type === "public");
  const tage = kalenderTage(jahr, {
    regeln,
    ausnahmen,
    staetten,
    feiertage: new Set(holidays.map((day) => day.date.slice(0, 10))),
  }).map(({ datum, art, ausnahme_id }) => ({ datum, art, ausnahme_id }));
  return { monat, canWrite, staetten: staetten.map(({ id, name }) => ({ id, name })), tage };
}

export function entryMeta(userId: string, jahr: SupportedTaxYear, entry: Entry, canRead: boolean) {
  if (!canRead) return { canWrite: false };
  const calendar =
    entry.kind === "n.wege" || entry.kind === "n.homeoffice"
      ? kalenderSummeFuer(database, userId, jahr, readProfile(database, userId))
      : { fahrten: {}, strecken: [], homeofficeTage: 0 };
  return { jahr, canWrite: true, amountCent: entryAmountCent(entry, JAHRESWERTE[jahr], calendar) };
}
