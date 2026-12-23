import { EntrySchema } from "@tax-tracker/shared/contracts/entry";
import type { Metadata } from "next";
import { isEntryGroup, isNachweisFilter } from "@/components/app/entry-filter";
import { BelegeView } from "@/components/app/belege-view";
import { wohnortOptionen } from "@/components/app/profile-values";
import { profileApi } from "@/components/app/profile-data";
import { TransmittedNotice } from "@/components/app/tax-year";
import { loadTaxYear, requestTaxYear } from "@/components/app/tax-year-data";
import { api } from "@/lib/api";

export const metadata: Metadata = { title: "Belege" };

export default async function BelegePage({
  searchParams,
}: {
  searchParams: Promise<{ jahr?: string | string[]; filter?: string | string[] }>;
}) {
  const params = await searchParams;
  const jahr = await requestTaxYear(params.jahr);
  const kind = EntrySchema.options.find((schema) => schema.shape.kind.value === params.filter)?.shape.kind.value;
  const filter = isEntryGroup(params.filter) || isNachweisFilter(params.filter) ? params.filter : (kind ?? "alle");
  const [year, profileResult, documentResult, certificateResult] = await Promise.all([
    loadTaxYear(jahr),
    profileApi.get({ query: { jahr } }).catch(() => null),
    api.api.v1.documents.get().catch(() => null),
    api.api.v1.certificates.get().catch(() => null),
  ]);
  const profile = profileResult?.data?.profile;
  const staetten = profile?.staetten.map(({ id, label }) => ({ id, label })) ?? [];

  const locked = year?.status === "uebermittelt";
  return (
    <BelegeView
      key={jahr}
      jahr={jahr}
      entries={year?.entries ?? []}
      certificates={certificateResult?.data?.certificates ?? null}
      documents={documentResult?.data?.documents ?? null}
      staetten={staetten}
      commuteDistances={profileResult?.data?.commuteDistances ?? []}
      wohnorte={profile ? wohnortOptionen(profile.adressen) : []}
      filter={filter}
      locked={locked}
      notice={locked ? <TransmittedNotice /> : null}
    />
  );
}
