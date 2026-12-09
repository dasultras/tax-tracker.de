import type { SupportedTaxYear } from "@tax-tracker/shared/steuer/jahreswerte";
import { toast } from "sonner";
import { getBrowserApi } from "@/lib/api-client";

export async function recheckElster(jahr: SupportedTaxYear) {
  try {
    const { data } = await getBrowserApi().api.v1.years({ jahr }).validate.post();
    if (!data) toast.error("Die ELSTER-Prüfung konnte nicht abgeschlossen werden.");
    else if (data.valid) toast.success("ELSTER-Prüfung ohne Fehler.");
    else if (!data.submission.stale) toast.error("Die Prüfung hat offene Fehler gefunden.");
  } catch {
    toast.error("Die ELSTER-Prüfung konnte nicht abgeschlossen werden.");
  }
}
