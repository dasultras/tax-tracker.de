import { ProfileDraftSchema } from "@tax-tracker/shared/contracts/profile";
import { Elysia, t } from "elysia";
import { database } from "../db";
import { authMacro } from "../auth";
import { logEvent } from "../logger";
import { requireEricNotice } from "../services/eric-notice";
import { searchAddresses } from "../services/addresses";
import { listAllFinanzaemter, listFinanzaemter, listLandnummern, makeStnr13 } from "../services/eric";
import { checkProfile, readProfile, saveWebProfile } from "../services/profile";
import { findTaxYear } from "../services/tax-years";
import { yearResponse } from "./tax-years";

export const profileRoutes = new Elysia({ prefix: "/api/v1/profile" })
  .use(authMacro)
  .get(
    "",
    ({ user, query, set }) =>
      yearResponse(() => {
        set.headers["cache-control"] = "no-store";
        const year = query.jahr === undefined ? undefined : findTaxYear(database, user.id, query.jahr);
        return readProfile(database, user.id, year?.id);
      }),
    { auth: true, query: t.Object({ jahr: t.Optional(t.Numeric()) }) },
  )
  .put(
    "",
    ({ user, body, status, set }) =>
      yearResponse(async () => {
        set.headers["cache-control"] = "no-store";
        requireEricNotice(user.id);
        const errors = await checkProfile(body);
        if (errors.length === 0)
          return (
            (await saveWebProfile(user.id, body)) ??
            status(409, { message: "Das Profil wurde zwischenzeitlich geändert. Lade die Seite neu." })
          );
        for (const { path } of errors) logEvent("warn", "profile_check_failed", { field: path, reason: "eric" });
        return status(422, { type: "validation" as const, errors });
      }),
    { auth: true, body: ProfileDraftSchema },
  )
  .get(
    "/finanzaemter",
    ({ user, query: { land }, status }) =>
      yearResponse(async () => {
        requireEricNotice(user.id);
        if (land === undefined) return { landnummern: await listLandnummern() };
        const finanzaemter = await listFinanzaemter(land);
        return finanzaemter ? { finanzaemter } : status(404, { error: "Unknown Finanzamt land number" });
      }),
    { auth: true, query: t.Object({ land: t.Optional(t.String({ pattern: "^[0-9]{2}$" })) }) },
  )
  .get(
    "/finanzaemter/alle",
    ({ user }) =>
      yearResponse(async () => {
        requireEricNotice(user.id);
        return { finanzaemter: await listAllFinanzaemter() };
      }),
    { auth: true },
  )
  // WHY: POST keeps the typed address out of URLs and therefore out of proxy access logs
  .post(
    "/adressen",
    ({ user, body: { q }, set, status }) =>
      yearResponse(async () => {
        requireEricNotice(user.id);
        set.headers["cache-control"] = "no-store";
        const adressen = await searchAddresses(q.trim());
        return adressen ? { adressen } : status(502, { error: "Address search unavailable" });
      }),
    { auth: true, body: t.Object({ q: t.String({ minLength: 3, maxLength: 200 }) }) },
  )
  .post(
    "/steuernummer",
    ({ user, body }) =>
      yearResponse(async () => {
        requireEricNotice(user.id);
        const stnr13 = await makeStnr13(body);
        return stnr13 ? { ok: true as const, stnr13 } : { ok: false as const };
      }),
    {
      auth: true,
      body: t.Object({
        steuernummerBescheid: t.String({ pattern: "^[0-9][0-9 /]{8,18}[0-9]$" }),
        landesNr: t.String({ pattern: "^[0-9]{2}$" }),
        bufaNr: t.String({ pattern: "^[0-9]{4}$" }),
      }),
    },
  );
