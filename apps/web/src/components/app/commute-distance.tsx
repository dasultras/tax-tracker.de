import { Route } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { getBrowserApi } from "@/lib/api-client";

const unavailable = "Die Entfernungsberechnung ist gerade nicht verfügbar.";

export function CommuteDistance({
  staetteId,
  wohnortId,
  unsaved,
  currentKm,
  onApply,
}: {
  staetteId?: string;
  wohnortId?: string;
  unsaved?: boolean;
  currentKm?: number;
  onApply?: (km: number) => void;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<{ km: number; routeKm: number }>();
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);

  async function calculate() {
    if (!staetteId) return;
    const controller = new AbortController();
    request.current = controller;
    setPending(true);
    setError("");
    setResult(undefined);
    try {
      const { data, error: failure } = await getBrowserApi().api.v1.profile.entfernung.post(
        { staette_id: staetteId, wohnort_id: wohnortId || undefined },
        { fetch: { signal: controller.signal } },
      );
      if (controller.signal.aborted) return;
      if (!data) {
        setError(failure?.status === 422 && "error" in failure.value ? failure.value.error : unavailable);
        return;
      }
      if (data.km > 0) onApply?.(data.km);
      setResult(data);
    } catch {
      setError(unavailable);
    } finally {
      setPending(false);
    }
  }

  const route = result?.routeKm.toLocaleString("de-DE", { minimumFractionDigits: 1 });
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs">
      <Button type="button" size="sm" variant="outline" disabled={pending || !staetteId || unsaved} onClick={calculate}>
        <Route aria-hidden="true" /> {pending ? "Wird berechnet …" : "Entfernung berechnen"}
      </Button>
      {unsaved && <span className="text-muted-foreground">Speichere zuerst das Profil.</span>}
      {error && (
        <span role="alert" className="text-destructive">
          {error}
        </span>
      )}
      {result && (!onApply || !result.km || result.km === currentKm) && (
        <span role="status" className="font-medium">
          {result.km === 0
            ? `Unter 1 km (${route} km) – erst ab 1 vollem Kilometer ansetzbar.`
            : onApply
              ? `Vorschlag übernommen: ${result.km} km · kürzeste Strecke ${route} km, abgerundet · OpenStreetMap / Valhalla`
              : `${result.km} km · kürzeste Strecke: ${route} km, abgerundet`}
        </span>
      )}
    </div>
  );
}

export function CommuteSource() {
  return (
    <p className="text-xs text-muted-foreground">
      Nur auf Klick sendet dieser Server die Adressen an Photon und die Koordinaten an FOSSGIS Valhalla, ohne deine
      IP-Adresse. Daten ©{" "}
      <a
        href="https://www.openstreetmap.org/copyright"
        target="_blank"
        rel="noopener noreferrer"
        className="underline underline-offset-2 hover:text-accent"
      >
        OpenStreetMap-Mitwirkende
      </a>
    </p>
  );
}
