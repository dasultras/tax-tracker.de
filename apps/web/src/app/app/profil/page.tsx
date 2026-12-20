import type { Metadata } from "next";
import { EricNotice } from "@/components/app/eric-notice";
import { profileApi } from "@/components/app/profile-data";
import { ProfileForm } from "@/components/app/profile-form";
import { ScreenHeader } from "@/components/app/screen";
import { loadElsterErrors, requestTaxYear } from "@/components/app/tax-year-data";
import { getMe } from "@/lib/api";

export const metadata: Metadata = { title: "Profil" };

export default async function ProfilePage({
  searchParams,
}: {
  searchParams: Promise<{ jahr?: string | string[]; feld?: string | string[] }>;
}) {
  const { jahr, feld } = await searchParams;
  const me = await getMe();
  const header = <ScreenHeader title="Profil" subtitle="Hier pflegst du die Stammdaten für deine Steuererklärungen." />;
  if (!me.ericNoticeAcknowledged) {
    return (
      <div className="mx-auto grid max-w-3xl gap-6 sm:gap-8">
        {header}
        <EricNotice accountId={me.id} />
      </div>
    );
  }
  const profileRequest = profileApi.get().catch(() => null);
  const officesRequest = profileApi.finanzaemter.alle.get().catch(() => null);
  const year = await requestTaxYear(jahr);
  const elsterRequest = loadElsterErrors(year, (ref) => ("profile" in ref ? ref.profile : undefined));
  const [result, offices, elsterErrors] = await Promise.all([profileRequest, officesRequest, elsterRequest]);

  return (
    <div className="mx-auto grid max-w-3xl gap-6 sm:gap-8">
      {header}
      {result?.data ? (
        <ProfileForm
          profile={result.data.profile}
          legacyWohnortId={result.data.legacyWohnortId}
          commuteDistances={result.data.commuteDistances}
          offices={offices?.data?.finanzaemter ?? []}
          jahr={year}
          elsterErrors={elsterErrors}
          focus={typeof feld === "string" ? feld : undefined}
        />
      ) : (
        <p role="alert" className="text-sm text-destructive-strong">
          Dein Profil konnte nicht geladen werden. Lade die Seite erneut.
        </p>
      )}
    </div>
  );
}
