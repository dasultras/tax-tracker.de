import { ProfileSchema } from "@tax-tracker/shared/contracts/profile";
import { Elysia, t } from "elysia";
import { authMacro } from "../auth";
import { logEvent } from "../logger";
import { listFinanzaemter, listLandnummern, makeStnr13 } from "../services/eric";
import { checkProfile, getProfile, saveProfile } from "../services/profile";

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
    async ({ user, body, status }) => {
      const errors = await checkProfile(body);
      if (errors.length === 0) return { profile: saveProfile(user.id, body) };
      for (const { path } of errors) logEvent("warn", "profile_check_failed", { field: path, reason: "eric" });
      return status(422, { type: "validation" as const, errors });
    },
    { auth: true, body: ProfileSchema },
  )
  .get(
    "/finanzaemter",
    async ({ query: { land }, status }) => {
      if (land === undefined) return { landnummern: await listLandnummern() };
      const finanzaemter = await listFinanzaemter(land);
      return finanzaemter ? { finanzaemter } : status(404, { error: "Unknown Finanzamt land number" });
    },
    { auth: true, query: t.Object({ land: t.Optional(t.String({ pattern: "^[0-9]{2}$" })) }) },
  )
  .post(
    "/steuernummer",
    async ({ body }) => {
      const stnr13 = await makeStnr13(body);
      return stnr13 ? { ok: true as const, stnr13 } : { ok: false as const };
    },
    {
      auth: true,
      body: t.Object({
        steuernummerBescheid: t.String({ pattern: "^[0-9][0-9 /]{8,18}[0-9]$" }),
        landesNr: t.String({ pattern: "^[0-9]{2}$" }),
        bufaNr: t.String({ pattern: "^[0-9]{4}$" }),
      }),
    },
  );
