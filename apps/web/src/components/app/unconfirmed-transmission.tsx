"use client";

import type { SupportedTaxYear } from "@tax-tracker/shared/steuer/jahreswerte";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";
import { errorMessage } from "@/components/app/certificate-upload";
import { timestampFormat } from "@/components/app/elster-submission";
import type { Validation } from "@/components/app/erklaerung-view";
import { Surface, SurfaceTitle } from "@/components/app/screen";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { getBrowserApi } from "@/lib/api-client";

const OUTCOMES = [
  {
    received: true,
    label: "Angekommen",
    title: "Hat dein Finanzamt den Eingang bestätigt?",
    text: "Das Jahr gilt dann als übermittelt und bleibt endgültig schreibgeschützt. Ein Transferticket und ein Übertragungsprotokoll gibt es dafür nicht.",
    confirm: "Ja, ist angekommen",
    done: "Die Erklärung ist als übermittelt eingetragen.",
  },
  {
    received: false,
    label: "Nicht angekommen",
    title: "Hat dein Finanzamt bestätigt, dass nichts angekommen ist?",
    text: "Das Jahr lässt sich dann wieder bearbeiten und senden. Ist die Erklärung doch angekommen, gibst du sie damit doppelt ab.",
    confirm: "Ja, Jahr freigeben",
    done: "Du kannst das Steuerjahr wieder bearbeiten.",
  },
] as const;

export function UnconfirmedTransmission({
  jahr,
  transmission: { id, createdAt },
}: {
  jahr: SupportedTaxYear;
  transmission: NonNullable<Validation["unconfirmedTransmission"]>;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function resolve({ received, done }: (typeof OUTCOMES)[number]) {
    startTransition(async () => {
      const { error } = await getBrowserApi().api.v1.years({ jahr }).outcome.post({ submissionId: id, received });
      if (error) toast.error(errorMessage(error.value, "Das Ergebnis konnte nicht gespeichert werden."));
      else toast.success(done);
      router.refresh();
    });
  }

  return (
    <Surface aria-labelledby="unconfirmed-heading">
      <SurfaceTitle id="unconfirmed-heading">Ist deine Erklärung angekommen?</SurfaceTitle>
      <p className="mt-3 max-w-[70ch] text-sm">
        Du hast die Erklärung am <time dateTime={createdAt}>{timestampFormat.format(new Date(createdAt))}</time>{" "}
        verbindlich gesendet, aber die App hat noch keine Bestätigung von ELSTER. Lade die Seite in ein paar Minuten
        neu. Steht die Frage dann immer noch hier, frag dein Finanzamt, ob die Erklärung eingegangen ist, und trage das
        Ergebnis ein. Bis dahin bleibt das Jahr gesperrt.
      </p>
      <div className="mt-4 flex flex-wrap gap-2">
        {OUTCOMES.map((outcome) => (
          <AlertDialog key={outcome.label}>
            <AlertDialogTrigger asChild>
              <Button variant="outline" disabled={pending}>
                {outcome.label}
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent className="max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] overflow-y-auto">
              <AlertDialogHeader>
                <AlertDialogTitle>{outcome.title}</AlertDialogTitle>
                <AlertDialogDescription>{outcome.text}</AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel type="button">Abbrechen</AlertDialogCancel>
                <AlertDialogAction
                  type="button"
                  variant={outcome.received ? "default" : "destructive"}
                  onClick={() => resolve(outcome)}
                >
                  {outcome.confirm}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        ))}
      </div>
    </Surface>
  );
}
