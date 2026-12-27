import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { EricNotice } from "@/components/app/eric-notice";
import { ErklaerungView } from "@/components/app/erklaerung-view";
import { profileApi } from "@/components/app/profile-data";
import { requestTaxYear } from "@/components/app/tax-year-data";
import { api, getMe } from "@/lib/api";

export const metadata: Metadata = { title: "Erklärung" };

export default async function ErklaerungPage({
  searchParams,
}: {
  searchParams: Promise<{ jahr?: string | string[] }>;
}) {
  const jahr = await requestTaxYear((await searchParams).jahr);
  const [{ data, error }, certificates, me, offices] = await Promise.all([
    api.api.v1.years({ jahr }).validation.get(),
    api.api.v1.certificates.get(),
    getMe(),
    profileApi.finanzaemter.alle.get().catch(() => null),
  ]);
  if (error?.status === 401 || certificates.error?.status === 401) redirect("/login");
  // INVARIANT: read the profile after the input hash, so ELSTER never gets a newer name or office than the dialog shows.
  const profile = (await profileApi.get({ query: { jahr } })).data?.profile;
  if (!data || !certificates.data || profile === undefined)
    throw new Error("Die Erklärung konnte nicht geladen werden.");

  return (
    <ErklaerungView
      key={jahr}
      jahr={jahr}
      data={data}
      certificates={certificates.data.certificates}
      name={[profile?.person.vorname, profile?.person.name].filter(Boolean).join(" ")}
      finanzamt={offices?.data?.finanzaemter.find(({ bufaNr }) => bufaNr === profile?.bufa)?.name ?? profile?.bufa}
      ericNotice={me.ericNoticeAcknowledged ? null : <EricNotice accountId={me.id} />}
    />
  );
}
