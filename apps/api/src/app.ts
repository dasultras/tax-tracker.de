import { healthSchema } from "@tax-tracker/shared/contracts/health";
import { Elysia } from "elysia";
import { mcp } from "./mcp";
import { healthRoutes } from "./routes/health";
import { getHealth } from "./services/health";

export const app = new Elysia().get("/health", getHealth, { response: healthSchema }).use(healthRoutes).use(mcp);

export type App = typeof app;
