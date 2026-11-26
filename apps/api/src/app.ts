import { healthSchema } from "@tax-tracker/shared/contracts/health";
import { Elysia } from "elysia";
import { auth } from "./auth";
import { logEvent } from "./logger";
import { mcp } from "./mcp";
import { entryRoutes } from "./routes/entries";
import { healthRoutes } from "./routes/health";
import { meRoutes } from "./routes/me";
import { profileRoutes } from "./routes/profile";
import { taxYearRoutes } from "./routes/tax-years";
import { taxValidationRoutes } from "./routes/tax-validation";
import { getHealth } from "./services/health";

export const app = new Elysia()
  .onError(({ code, error, status, request }) => {
    const meta = { method: request.method, path: new URL(request.url).pathname };
    // WHY: Elysia echoes the rejected input as `value`/`found`, which may carry Class B data.
    if (code === "VALIDATION") {
      for (const { path } of error.all) logEvent("warn", "validation_failed", { ...meta, status: 422, field: path });
      return status(422, {
        type: "validation",
        on: error.type,
        errors: error.all.map(({ path, message }) => ({ path, message })),
      });
    }
    if (code !== "NOT_FOUND") logEvent("error", "request_failed", { ...meta, code: String(code) });
  })
  .get("/health", getHealth, { response: healthSchema })
  .all("/.well-known/*", ({ request }) => auth.handler(request), { parse: "none" })
  .all("/api/auth/*", ({ request }) => auth.handler(request), { parse: "none" })
  .use(healthRoutes)
  .use(meRoutes)
  .use(profileRoutes)
  .use(taxYearRoutes)
  .use(taxValidationRoutes)
  .use(entryRoutes)
  .use(mcp);

export type App = typeof app;
