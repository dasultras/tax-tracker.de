import { healthSchema } from "@tax-tracker/shared/contracts/health";
import { Elysia } from "elysia";
import { getHealth } from "../services/health";

export const healthRoutes = new Elysia({ prefix: "/api/v1" }).get("/health", getHealth, { response: healthSchema });
