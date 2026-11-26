import { z } from "zod";

export const healthSchema = z.object({ status: z.literal("ok") });
export const mcpStatusScope = "mcp:status";

export type Health = z.infer<typeof healthSchema>;
