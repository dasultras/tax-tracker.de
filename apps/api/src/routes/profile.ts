import { CommuteRequestSchema, ProfileDraftSchema } from "@tax-tracker/shared/contracts/profile";
import { Elysia, t } from "elysia";
import { authMacro } from "../auth";
import { logEvent } from "../logger";
import { requireEricNotice } from "../services/eric-notice";
import { calculateCommuteDistance, searchAddresses } from "../services/addresses";
import { listAllFinanzaemter, listFinanzaemter, listLandnummern, makeStnr13 } from "../services/eric";
import { checkProfile, getProfile, saveProfile } from "../services/profile";
import { yearResponse } from "./tax-years";

export const profileRoutes = new Elysia({ prefix: "/api/v1/profile" })
  .use(authMacro)
  .get(
    "",
    async ({ user, set }) => {
      set.headers["cache-control"] = "no-store";
      return { profile: await getProfile(user.id) };
    },
    { auth: true },
  )
  .put(
    "",
    ({ user, body, status }) =>
      yearResponse(async () => {
        requireEricNotice(user.id);
        const errors = await checkProfile(body);
        if (errors.length === 0) return { profile: saveProfile(user.id, body) };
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
    "/entfernung",
    ({ user, body, set, status }) =>
      yearResponse(async () => {
        set.headers["cache-control"] = "no-store";
        requireEricNotice(user.id);
        const profile = await getProfile(user.id);
        const workplace = profile?.staetten.find(({ id }) => id === body.staette_id);
        const home = body.wohnort_id
          ? profile?.fruehere_adressen?.find(({ id }) => id === body.wohnort_id)
          : profile?.adresse;
        if (!workplace?.strasse?.trim() || !workplace.ort?.trim())
          return status(422, { error: "Speichere die Tätigkeitsstätte mit Straße und Ort im Profil." });
        if (!home?.strasse?.trim() || !home.ort?.trim())
          return status(422, { error: "Speichere den Wohnort mit Straße und Ort im Profil." });
        const distance = await calculateCommuteDistance(home, workplace);
        if (distance === "unresolved")
          return status(422, { error: "Keine Strecke gefunden. Prüfe die Adressen im Profil." });
        if (distance === "unavailable")
          return status(502, { error: "Die Entfernungsberechnung ist gerade nicht verfügbar." });
        return distance;
      }),
    { auth: true, body: CommuteRequestSchema },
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
