import { healthSchema } from "@tax-tracker/shared/contracts/health";
import { Elysia } from "elysia";
import { auth } from "./auth";
import { mcp } from "./mcp";
import { entryRoutes } from "./routes/entries";
import { healthRoutes } from "./routes/health";
import { meRoutes } from "./routes/me";
import { taxYearRoutes } from "./routes/tax-years";
import { getHealth } from "./services/health";

export const app = new Elysia()
  .onError(({ code, error, status }) => {
    // WHY: Elysia echoes the rejected input as `value`/`found`, which may carry Class B data.
    if (code === "VALIDATION") {
      return status(422, {
        type: "validation",
        on: error.type,
        errors: error.all.map(({ path, message }) => ({ path, message })),
      });
    }
  })
  .get("/health", getHealth, { response: healthSchema })
  .all("/.well-known/*", ({ request }) => auth.handler(request), { parse: "none" })
  .all("/api/auth/*", ({ request }) => auth.handler(request), { parse: "none" })
  .use(healthRoutes)
  .use(meRoutes)
  .use(taxYearRoutes)
  .use(entryRoutes)
  .use(mcp);

export type App = typeof app;
