import { ERIC_NOTICE_VERSION, meSchema } from "@tax-tracker/shared/contracts/me";
import { Elysia, t } from "elysia";
import { authMacro, passkeyRpId } from "../auth";
import { acknowledgeEricNotice, hasAcknowledgedEricNotice } from "../services/eric-notice";

export const meRoutes = new Elysia({ prefix: "/api/v1" })
  .use(authMacro)
  .get(
    "/me",
    ({ user: { id, name, email }, set }) => {
      set.headers["cache-control"] = "no-store";
      return { id, name, email, passkeyRpId, ericNoticeAcknowledged: hasAcknowledgedEricNotice(id) };
    },
    { auth: true, response: meSchema },
  )
  .put(
    "/me/eric-notice",
    ({ user, body, status }) => {
      if (body.accountId !== user.id) return status(409);
      acknowledgeEricNotice(user.id);
      return status(204);
    },
    {
      auth: true,
      body: t.Object(
        { accountId: t.String({ minLength: 1 }), version: t.Literal(ERIC_NOTICE_VERSION) },
        { additionalProperties: false },
      ),
    },
  );
