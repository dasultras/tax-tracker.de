import { z } from "zod";

const isoDate = z.iso.date();

export function parseGermanDate(input: string): string | undefined {
  const match = /^(\d{2})\.?(\d{2})\.?(\d{4})$/.exec(input);
  const iso = match ? `${match[3]}-${match[2]}-${match[1]}` : "";
  return isoDate.safeParse(iso).success ? iso : undefined;
}

export function formatGermanDate(iso: string): string | undefined {
  return isoDate.safeParse(iso).success ? iso.split("-").toReversed().join(".") : undefined;
}
