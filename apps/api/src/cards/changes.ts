import type { SavedEntry } from "@tax-tracker/shared/contracts/cards";
import { previousDay } from "@tax-tracker/shared/steuer/kalender";

export function dayRanges(dates: readonly string[]) {
  const ranges: { ab: string; bis: string }[] = [];
  for (const date of dates.toSorted()) {
    const last = ranges.at(-1);
    if (last && last.bis === previousDay(date)) last.bis = date;
    else ranges.push({ ab: date, bis: date });
  }
  return ranges;
}

export function entryUpdate(jahr: number, entry: SavedEntry, changes: Record<string, unknown>) {
  return {
    jahr,
    id: entry.id,
    expected_updated_at: entry.updatedAt,
    kind: entry.kind,
    titel: entry.titel,
    datum: entry.datum,
    payload: { ...entry.payload, ...changes },
    herkunft: entry.herkunft,
    document_id: entry.documentId,
    idempotency_key: entry.idempotencyKey,
  };
}
