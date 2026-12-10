import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { KalenderView } from "@/components/app/kalender-view";
import { profileApi } from "@/components/app/profile-data";
import { requestTaxYear } from "@/components/app/tax-year-data";
import { api } from "@/lib/api";

export const metadata: Metadata = { title: "Kalender" };

export default async function KalenderPage({ searchParams }: { searchParams: Promise<{ jahr?: string | string[] }> }) {
  const jahr = await requestTaxYear((await searchParams).jahr);
  const [kalender, profileResult] = await Promise.all([
    api.api.v1.kalender({ jahr }).get(),
    profileApi.get().catch(() => null),
  ]);
  if (kalender.error?.status === 401) redirect("/login");
  if (!kalender.data) throw new Error("Kalender konnte nicht geladen werden.");
  const staetten = profileResult?.data?.profile?.staetten.map(({ id, label }) => ({ id, label })) ?? [];

  return <KalenderView key={jahr} jahr={jahr} kalender={kalender.data} staetten={staetten} />;
}
