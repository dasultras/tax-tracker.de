import { meSchema } from "@tax-tracker/shared/contracts/me";
import { Elysia } from "elysia";
import { authMacro } from "../auth";

export const meRoutes = new Elysia({ prefix: "/api/v1" })
  .use(authMacro)
  .get("/me", ({ user: { id, name, email } }) => ({ id, name, email }), { auth: true, response: meSchema });
