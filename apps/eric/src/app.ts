import { Elysia } from "elysia";

export const app = new Elysia().get("/health", () => ({ status: "ok", native: "not_initialized" }) as const);
