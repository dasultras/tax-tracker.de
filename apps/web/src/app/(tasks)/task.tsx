import { receiptsPath, setupPath } from "@tax-tracker/shared/contracts/cards";
import { isActiveCertificate } from "@tax-tracker/shared/contracts/certificate";
import { missingProfileBlocks } from "@tax-tracker/shared/contracts/profile";
import type { SupportedTaxYear } from "@tax-tracker/shared/steuer/jahreswerte";
import { CertificateUpload } from "@/components/app/certificate-upload";
import { EricNotice } from "@/components/app/eric-notice";
import { profileApi } from "@/components/app/profile-data";
import { ProfileForm } from "@/components/app/profile-form";
import { Surface } from "@/components/app/screen";
import { TransmittedNotice } from "@/components/app/tax-year";
import { loadTaxYear, requestTaxYear } from "@/components/app/tax-year-data";
import { api, getMe } from "@/lib/api";
import { getRequestTime } from "@/lib/request-time";
import { Retrieval } from "./retrieval";
import { TaskDone } from "./task-done";

export async function Task({ jahr }: { jahr?: SupportedTaxYear }) {
  const me = await getMe(jahr ? receiptsPath(jahr) : setupPath);
  const title = (
    <h1 className="text-2xl leading-tight font-bold tracking-tight sm:text-3xl">
      {jahr ? `Bescheinigungen ${jahr} abrufen` : "Einrichtung"}
    </h1>
  );
  if (jahr && (await loadTaxYear(jahr))?.status === "uebermittelt")
    return (
      <>
        {title}
        <TransmittedNotice />
      </>
    );
  if (!me.ericNoticeAcknowledged)
    return (
      <>
        {title}
        <EricNotice accountId={me.id} />
      </>
    );

  const { data } = await profileApi.get();
  if (!data) throw new Error("Dein Profil konnte nicht geladen werden.");
  const { profile, commuteDistances } = data;
  if (jahr ? !profile?.person.idnr : !profile || missingProfileBlocks(profile).size > 0) {
    const offices = await profileApi.finanzaemter.alle.get().catch(() => null);
    return (
      <>
        {title}
        <h2 className="text-lg font-semibold">{jahr ? "Ergänze deine Steuer-ID für den Abruf." : "Steuerprofil"}</h2>
        <ProfileForm
          profile={profile}
          commuteDistances={commuteDistances}
          offices={offices?.data?.finanzaemter ?? []}
          jahr={jahr ?? (await requestTaxYear())}
          elsterErrors={{}}
          focus={jahr ? "person.idnr" : undefined}
        />
      </>
    );
  }
  const result = await api.api.v1.certificates.get();
  if (!result.data) throw new Error("Die Zertifikate konnten nicht geladen werden.");
  const now = getRequestTime();
  const certificates = result.data.certificates.filter((certificate) => isActiveCertificate(certificate, now));
  return (
    <>
      {title}
      {!certificates.length ? (
        <Surface>
          {result.data.certificates.length > 0 && (
            <p className="mb-4">Du brauchst ein gültiges persönliches ELSTER-Zertifikat.</p>
          )}
          <CertificateUpload hasActive={false} />
        </Surface>
      ) : jahr ? (
        <Retrieval jahr={jahr} certificates={certificates} />
      ) : (
        <TaskDone />
      )}
    </>
  );
}
