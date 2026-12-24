import { healthSchema } from "@tax-tracker/shared/contracts/health";
import { Elysia } from "elysia";
import { auth, getSignInProviders } from "./auth";
import { logEvent } from "./logger";
import { mcp } from "./mcp";
import { certificateRoutes } from "./routes/certificates";
import { createDocumentRoutes } from "./routes/documents";
import { edatenRoutes } from "./routes/edaten";
import { entryRoutes } from "./routes/entries";
import { healthRoutes } from "./routes/health";
import { kalenderRoutes } from "./routes/kalender";
import { meRoutes } from "./routes/me";
import { profileRoutes } from "./routes/profile";
import { taxYearRoutes } from "./routes/tax-years";
import { createTaxValidationRoutes } from "./routes/tax-validation";
import { getHealth } from "./services/health";

const SAFE_FIELD = /^[a-zA-Z0-9._[\]/]{1,80}$/;

function safePath(request: Request, route?: string): string {
  if (route && route.startsWith("/")) return route;
  return new URL(request.url).pathname
    .replace(/\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(?=\/|$)/gi, "/:id")
    .replace(/\/\d+(?=\/|$)/g, "/:n");
}

export const app = new Elysia()
  .onError(({ code, error, status, request, route }) => {
    const meta = { method: request.method, path: safePath(request, route) };
    // WHY: Elysia echoes the rejected input as `value`/`found`, which may carry Class B data.
    if (code === "VALIDATION") {
      for (const { path } of error.all) {
        logEvent("warn", "validation_failed", {
          ...meta,
          status: 422,
          ...(SAFE_FIELD.test(path) ? { field: path } : {}),
        });
      }
      return status(422, {
        type: "validation",
        on: error.type,
        errors: error.all.map(({ path, message }) => ({ path, message })),
      });
    }
    if (code === "PARSE") {
      logEvent("warn", "parse_failed", { ...meta, status: 400 });
      return status(400, { error: "Invalid request" });
    }
    if (code === "NOT_FOUND") return status(404, { error: "Not found" });
    logEvent("error", "request_failed", { ...meta, status: 500, code: String(code) });
    return status(500, { error: "Internal server error" });
  })
  .get("/health", getHealth, { response: healthSchema })
  .get("/api/v1/sign-in-providers", getSignInProviders)
  .all("/.well-known/*", ({ request }) => auth.handler(request), { parse: "none" })
  .all(
    "/api/auth/*",
    ({ request, params }) => {
      // WHY: registration is public and the proxy does not guarantee a trustworthy client IP.
      if (params["*"].replace(/\/+$/, "") === "oauth2/register") request.headers.delete("x-forwarded-for");
      return auth.handler(request);
    },
    { parse: "none" },
  )
  .use(healthRoutes)
  .use(meRoutes)
  .use(profileRoutes)
  .use(taxYearRoutes)
  .use(createTaxValidationRoutes())
  .use(entryRoutes)
  .use(edatenRoutes)
  .use(kalenderRoutes)
  .use(createDocumentRoutes())
  .use(certificateRoutes)
  .use(mcp);

export type App = typeof app;
