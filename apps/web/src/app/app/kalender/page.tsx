import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { KalenderView } from "@/components/app/kalender-view";
import { wohnortOptionen } from "@/components/app/profile-values";
import { profileApi } from "@/components/app/profile-data";
import { loadTaxYear, requestTaxYear } from "@/components/app/tax-year-data";
import { api } from "@/lib/api";

export const metadata: Metadata = { title: "Kalender" };

export default async function KalenderPage({ searchParams }: { searchParams: Promise<{ jahr?: string | string[] }> }) {
  const jahr = await requestTaxYear((await searchParams).jahr);
  const [kalender, profileResult, year, documentResult] = await Promise.all([
    api.api.v1.kalender({ jahr }).get(),
    profileApi.get({ query: { jahr } }).catch(() => null),
    loadTaxYear(jahr),
    api.api.v1.documents.get().catch(() => null),
  ]);
  if (kalender.error?.status === 401) redirect("/login");
  if (!kalender.data) throw new Error("Kalender konnte nicht geladen werden.");
  const profile = profileResult?.data?.profile;
  const staetten = profile?.staetten.map(({ id, label, von, bis }) => ({ id, label, von, bis })) ?? [];
  const belege = (year?.entries ?? []).flatMap(({ id, titel, kind, datum }) =>
    datum ? [{ id, titel, kind, datum }] : [],
  );

  return (
    <KalenderView
      key={jahr}
      jahr={jahr}
      kalender={kalender.data}
      staetten={staetten}
      commuteDistances={profileResult?.data?.commuteDistances ?? []}
      wohnorte={profile ? wohnortOptionen(profile.adressen) : []}
      belege={belege}
      documents={documentResult?.data?.documents ?? null}
      locked={year?.status === "uebermittelt"}
    />
  );
}
