"use client";

import { ERIC_NOTICE_VERSION } from "@tax-tracker/shared/contracts/me";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Surface, SurfaceTitle } from "@/components/app/screen";
import { EricPrivacyInformation } from "@/components/eric-privacy-information";
import { Button } from "@/components/ui/button";
import { getBrowserApi } from "@/lib/api-client";

export function EricNotice({ accountId }: { accountId: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState(false);

  function acknowledge() {
    setError(false);
    startTransition(async () => {
      try {
        const { response } = await getBrowserApi().api.v1.me["eric-notice"].put({
          accountId,
          version: ERIC_NOTICE_VERSION,
        });
        if (response.status === 204) {
          router.refresh();
          toast.success("Kenntnisnahme gespeichert.");
          return;
        }
      } catch {
        setError(true);
        return;
      }
      setError(true);
    });
  }

  return (
    <Surface aria-labelledby="eric-notice-title" className="space-y-4">
      <SurfaceTitle id="eric-notice-title">ELSTER-Datenschutzhinweise</SurfaceTitle>
      <div className="max-w-[70ch] space-y-3 text-sm leading-relaxed">
        <p>Bitte bestätige die Hinweise zum Profil und zu ERiC. Den Versand an ELSTER bestätigst du separat.</p>
        <p>
          Beim Speichern des Profils fragt unser Server fehlende oder geänderte Arbeitswege automatisch ab.
          Standardmäßig erhält Photon die Anschriften und FOSSGIS Valhalla die Koordinaten. Beide Dienste erhalten weder
          die IP-Adresse deines Geräts noch Angaben zu deinem Konto. Wir speichern die Kilometer verschlüsselt im
          Profil.{" "}
          <a href="/datenschutz" className="underline underline-offset-2">
            Datenschutzerklärung
          </a>
        </p>
        <EricPrivacyInformation />
      </div>
      <Button type="button" onClick={acknowledge} disabled={pending}>
        {pending ? "Kenntnisnahme wird gespeichert …" : "Kenntnisnahme bestätigen"}
      </Button>
      {error && (
        <p role="alert" className="text-sm text-destructive-strong">
          Die Bestätigung konnte nicht gespeichert werden. Lade die Seite neu und versuch es erneut.
        </p>
      )}
    </Surface>
  );
}
