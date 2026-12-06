import { z } from "zod";

export const ERIC_NOTICE_VERSION = "2026-12-06";

export const meSchema = z.object({
  id: z.string(),
  name: z.string(),
  email: z.email(),
  ericNoticeAcknowledged: z.boolean(),
});

export type Me = z.infer<typeof meSchema>;
