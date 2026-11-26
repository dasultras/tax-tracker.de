import { EntrySchema } from "@tax-tracker/shared/contracts/entry";
import type { Metadata } from "next";
import { BelegeView } from "@/components/app/belege-view";
import { loadTaxYear } from "@/components/app/tax-year-data";
import { selectedTaxYear, TransmittedNotice, YearSwitcher } from "@/components/app/year-switcher";

export const metadata: Metadata = { title: "Belege" };

export default async function BelegePage({
  searchParams,
}: {
  searchParams: Promise<{ jahr?: string | string[]; filter?: string | string[] }>;
}) {
  const params = await searchParams;
  const jahr = selectedTaxYear(params.jahr);
  const kind = EntrySchema.options.find((schema) => schema.shape.kind.value === params.filter)?.shape.kind.value;
  const filter = params.filter === "n" ? "n" : (kind ?? "alle");
  const year = await loadTaxYear(jahr);

  const locked = year?.status === "uebermittelt";
  return (
    <BelegeView
      key={jahr}
      jahr={jahr}
      entries={year?.entries ?? []}
      filter={filter}
      locked={locked}
      yearSwitcher={<YearSwitcher jahr={jahr} path="/app/belege" filter={filter === "alle" ? undefined : filter} />}
      notice={locked ? <TransmittedNotice /> : null}
    />
  );
}
