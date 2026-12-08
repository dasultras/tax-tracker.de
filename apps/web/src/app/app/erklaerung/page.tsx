import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { EricNotice } from "@/components/app/eric-notice";
import { ErklaerungView } from "@/components/app/erklaerung-view";
import { requestTaxYear } from "@/components/app/tax-year-data";
import { api, getMe } from "@/lib/api";

export const metadata: Metadata = { title: "Erklärung" };

export default async function ErklaerungPage({
  searchParams,
}: {
  searchParams: Promise<{ jahr?: string | string[] }>;
}) {
  const jahr = await requestTaxYear((await searchParams).jahr);
  const [{ data, error }, certificates, me] = await Promise.all([
    api.api.v1.years({ jahr }).validation.get(),
    api.api.v1.certificates.get(),
    getMe(),
  ]);
  if (error?.status === 401 || certificates.error?.status === 401) redirect("/login");
  if (!data || !certificates.data) throw new Error("Die Erklärung konnte nicht geladen werden.");

  return (
    <ErklaerungView
      key={jahr}
      jahr={jahr}
      data={data}
      certificates={certificates.data.certificates}
      ericNotice={me.ericNoticeAcknowledged ? null : <EricNotice accountId={me.id} />}
    />
  );
}
