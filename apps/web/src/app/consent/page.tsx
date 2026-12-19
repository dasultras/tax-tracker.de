import { mcpStatusScope, mcpTaxReadScope, mcpTaxWriteScope } from "@tax-tracker/shared/contracts/health";
import { parseEnv } from "@tax-tracker/shared/env";
import { TriangleAlert } from "lucide-react";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthScreen } from "@/components/auth/auth-screen";
import { ConsentActions } from "@/components/auth/consent-actions";
import { loadLegalConfig } from "@/lib/legal";

export const metadata: Metadata = { title: "MCP-Zugriff freigeben", robots: { index: false }, referrer: "no-referrer" };

const scopeLabels = new Map([
  [mcpStatusScope, "Serverstatus abrufen"],
  [mcpTaxReadScope, "Steuerjahre, Profilstatus, Jahreswerte, Einträge und Beleg-Metadaten lesen"],
  [mcpTaxWriteScope, "Einträge und Jahresangaben bearbeiten sowie Erklärungen mit ELSTER prüfen"],
  ["offline_access", "Die Verbindung ohne erneute Anmeldung verlängern"],
]);

type ConsentDetails = {
  name: string;
  scopes: string[];
  oauthQuery: string;
} & ({ registration: "cimd"; origin: string } | { registration: "dcr"; redirectUri: string });

export default async function ConsentPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(await searchParams)) {
    for (const item of Array.isArray(value) ? value : [value]) {
      if (item !== undefined) query.append(key, item);
    }
  }

  const { API_URL } = parseEnv(process.env);
  const endpoint = new URL("/api/v1/mcp/consent", API_URL);
  endpoint.search = query.toString();
  const response = query.has("sig")
    ? await fetch(endpoint, { headers: { cookie: (await cookies()).toString() }, cache: "no-store" }).catch(() => null)
    : null;
  if (response?.status === 401) redirect(`/login?${query}`);
  const details: ConsentDetails | null = response?.ok ? await response.json() : null;
  const legal = await loadLegalConfig();

  return (
    <AuthScreen title="MCP-Zugriff freigeben">
      {details ? (
        <>
          <p className="mt-2 text-muted-foreground">Diese Anwendung möchte sich mit deinem Tax-Tracker verbinden.</p>
          <div className="mt-6 border-y py-4">
            <p className="font-semibold break-all">{details.name}</p>
            <dl className="mt-2">
              <dt className="text-xs font-medium text-muted-foreground">
                {details.registration === "dcr" ? "Weiterleitungsadresse" : "Herkunft des Metadatendokuments"}
              </dt>
              <dd className="mt-0.5 text-sm break-all text-foreground">
                {details.registration === "dcr" ? details.redirectUri : details.origin}
              </dd>
            </dl>
            {details.registration === "dcr" && (
              <div className="mt-3 rounded-lg border border-warning/25 bg-warning-subtle px-3 py-2 text-sm">
                <h2 className="flex items-center gap-2 font-semibold text-warning">
                  <TriangleAlert aria-hidden="true" className="size-4 shrink-0" />
                  Ungeprüfte Client-Identität
                </h2>
                <p className="mt-1">
                  Bei der dynamischen Registrierung gibt die Anwendung Namen und Anbieter selbst an. Prüfe vor der
                  Freigabe die Weiterleitungsadresse oben.
                </p>
              </div>
            )}
          </div>
          <h2 className="mt-6 text-sm font-semibold">Angefragte Berechtigungen</h2>
          <ul className="mt-2 mb-6 list-disc space-y-1 pl-5 text-sm text-muted-foreground">
            {details.scopes.map((entry) => (
              <li className="break-all" key={entry}>
                {scopeLabels.get(entry) ?? entry}
              </li>
            ))}
          </ul>
          <p className="mb-6 text-sm text-muted-foreground">
            Mit der Freigabe willigst du ausdrücklich ein, dass die Anwendung im Rahmen der gewählten Berechtigungen
            auch KI-Namen und Beschäftigungszeiträume deiner Tätigkeitsstätten sowie sensible Steuerangaben (z. B.
            Kirchensteuer, Gewerkschaftsbeiträge, Parteispenden) verarbeiten darf. Was die Anwendung abruft, verarbeitet
            ihr Anbieter in eigener Verantwortung
            {legal.status !== "unconfigured" && (
              <>
                {" "}
                (siehe{" "}
                <Link href="/datenschutz" className="rounded-sm text-accent underline">
                  Datenschutzerklärung von Tax-Tracker
                </Link>
                )
              </>
            )}
            .
          </p>
          <ConsentActions oauthQuery={details.oauthQuery} scope={details.scopes.join(" ")} />
        </>
      ) : (
        <p className="mt-2 text-muted-foreground">
          Die Anfrage ist ungültig oder nicht mehr verfügbar. Starte die Verbindung in deiner Anwendung erneut.
        </p>
      )}
    </AuthScreen>
  );
}
