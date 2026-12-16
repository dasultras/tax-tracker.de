import { z } from "zod";

// WHY: ERiC rejects anything outside ISO-8859-15 (emojis → ERIC_IO_UNGUELTIGE_UTF8_SEQUENZ); control chars incl. newlines break XML text
export const ISO_8859_15 = /^[\x20-\x7E\xA0-\xA3\xA5\xA7\xA9-\xB3\xB5-\xB7\xB9-\xBB\xBF-\xFF€ŠšŽžŒœŸ]*$/;

export function xmlText(maxLength: number) {
  return z.string().trim().min(1).max(maxLength).regex(ISO_8859_15, "must be single-line ISO-8859-15 text");
}
