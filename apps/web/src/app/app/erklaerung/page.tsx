import { supportedTaxYearSchema, type SupportedTaxYear } from "@tax-tracker/shared/steuer/jahreswerte";
import { cn } from "cn";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { EricNotice } from "@/components/app/eric-notice";
import { ErklaerungView } from "@/components/app/erklaerung-view";
import { selectedTaxYear } from "@/components/app/year-switcher";
import { api, getMe } from "@/lib/api";

export const metadata: Metadata = { title: "Erklärung" };

function YearSwitcher({ jahr }: { jahr: SupportedTaxYear }) {
  return (
    <nav aria-label="Steuerjahr" className="inline-flex gap-1 rounded-full border bg-card p-1">
      {Array.from(supportedTaxYearSchema.values)
        .toReversed()
        .map((year) => (
          <Link
            key={year}
            href={`/app/erklaerung?jahr=${year}`}
            aria-current={year === jahr ? "page" : undefined}
            className={cn(
              "rounded-full px-3 py-2 font-mono text-sm font-semibold tabular-nums",
              year === jahr ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted",
            )}
          >
            {year}
          </Link>
        ))}
    </nav>
  );
}

export default async function ErklaerungPage({
  searchParams,
}: {
  searchParams: Promise<{ jahr?: string | string[] }>;
}) {
  const jahr = selectedTaxYear((await searchParams).jahr);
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
      yearSwitcher={<YearSwitcher jahr={jahr} />}
    />
  );
}
