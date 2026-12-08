import type { Metadata } from "next";
import { EricNotice } from "@/components/app/eric-notice";
import { profileApi } from "@/components/app/profile-data";
import { ProfileForm } from "@/components/app/profile-form";
import { ScreenHeader } from "@/components/app/screen";
import { getMe } from "@/lib/api";

export const metadata: Metadata = { title: "Profil" };

export default async function ProfilePage() {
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
  const [result, offices] = await Promise.all([profileRequest, officesRequest]);

  return (
    <div className="mx-auto grid max-w-3xl gap-6 sm:gap-8">
      {header}
      {result?.data ? (
        <ProfileForm profile={result.data.profile} offices={offices?.data?.finanzaemter ?? []} />
      ) : (
        <p role="alert" className="text-sm text-destructive-strong">
          Dein Profil konnte nicht geladen werden. Lade die Seite erneut.
        </p>
      )}
    </div>
  );
}
