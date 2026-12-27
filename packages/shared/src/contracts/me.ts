import { z } from "zod";

export const ERIC_NOTICE_VERSION = "2026-12-20";

export const meSchema = z.object({
  id: z.string(),
  name: z.string(),
  email: z.email(),
  passkeyRpId: z.string().nullable(),
  ericNoticeAcknowledged: z.boolean(),
});

export type Me = z.infer<typeof meSchema>;
