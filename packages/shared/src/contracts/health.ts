import { z } from "zod";

export const healthSchema = z.object({ status: z.literal("ok") });
export const mcpStatusScope = "mcp:status";
export const mcpTaxReadScope = "mcp:tax:read";
export const mcpTaxWriteScope = "mcp:tax:write";

export type Health = z.infer<typeof healthSchema>;
