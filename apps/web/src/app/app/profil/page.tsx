import type { Metadata } from "next";
import { profileApi } from "@/components/app/profile-data";
import { ProfileForm } from "@/components/app/profile-form";
import { ScreenHeader } from "@/components/app/screen";

export const metadata: Metadata = { title: "Profil" };

export default async function ProfilePage() {
  const profileRequest = profileApi.get().catch(() => null);
  const landsRequest = profileApi.finanzaemter.get().catch(() => null);
  const officesRequest = profileRequest.then((result) => {
    const land = result?.data?.profile?.bufa.slice(0, 2);
    return land ? profileApi.finanzaemter.get({ query: { land } }).catch(() => null) : null;
  });
  const [result, lands, offices] = await Promise.all([profileRequest, landsRequest, officesRequest]);
  const subtitle = "Hier pflegst du die Stammdaten für deine Steuererklärungen.";

  return (
    <div className="mx-auto grid max-w-3xl gap-6 sm:gap-8">
      <ScreenHeader title="Profil" subtitle={subtitle} />
      {result?.data ? (
        <ProfileForm
          profile={result.data.profile}
          lands={lands?.data?.landnummern ?? []}
          initialOffices={offices?.data?.finanzaemter ?? []}
        />
      ) : (
        <p role="alert" className="text-sm text-destructive-strong">
          Dein Profil konnte nicht geladen werden. Lade die Seite erneut.
        </p>
      )}
    </div>
  );
}
