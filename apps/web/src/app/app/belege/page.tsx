import { EntrySchema } from "@tax-tracker/shared/contracts/entry";
import type { Metadata } from "next";
import { isEntryGroup } from "@/components/app/entry-filter";
import { BelegeView } from "@/components/app/belege-view";
import { profileApi } from "@/components/app/profile-data";
import { loadTaxYear } from "@/components/app/tax-year-data";
import { selectedTaxYear, TransmittedNotice, YearSwitcher } from "@/components/app/year-switcher";
import { api } from "@/lib/api";

export const metadata: Metadata = { title: "Belege" };

export default async function BelegePage({
  searchParams,
}: {
  searchParams: Promise<{ jahr?: string | string[]; filter?: string | string[] }>;
}) {
  const params = await searchParams;
  const jahr = selectedTaxYear(params.jahr);
  const kind = EntrySchema.options.find((schema) => schema.shape.kind.value === params.filter)?.shape.kind.value;
  const filter = isEntryGroup(params.filter) ? params.filter : (kind ?? "alle");
  const [year, profileResult, documentResult] = await Promise.all([
    loadTaxYear(jahr),
    profileApi.get().catch(() => null),
    api.api.v1.documents.get().catch(() => null),
  ]);
  const staetten = profileResult?.data?.profile?.staetten.map(({ id, label }) => ({ id, label })) ?? [];

  const locked = year?.status === "uebermittelt";
  return (
    <BelegeView
      key={jahr}
      jahr={jahr}
      entries={year?.entries ?? []}
      documents={documentResult?.data?.documents ?? null}
      staetten={staetten}
      filter={filter}
      locked={locked}
      yearSwitcher={<YearSwitcher jahr={jahr} path="/app/belege" filter={filter === "alle" ? undefined : filter} />}
      notice={locked ? <TransmittedNotice /> : null}
    />
  );
}
