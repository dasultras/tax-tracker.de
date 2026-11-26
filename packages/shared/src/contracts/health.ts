import { z } from "zod";

export const healthSchema = z.object({ status: z.literal("ok") });
export const mcpStatusScope = "mcp:status";
export const mcpTaxScope = "mcp:tax";

export type Health = z.infer<typeof healthSchema>;
