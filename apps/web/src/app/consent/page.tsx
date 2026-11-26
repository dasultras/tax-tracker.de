import { mcpStatusScope, mcpTaxScope } from "@tax-tracker/shared/contracts/health";
import { parseEnv } from "@tax-tracker/shared/env";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { AuthScreen } from "@/components/auth/auth-screen";
import { ConsentActions } from "@/components/auth/consent-actions";

export const metadata: Metadata = { title: "MCP-Zugriff freigeben", robots: { index: false }, referrer: "no-referrer" };

const scopeLabels = new Map([
  [mcpStatusScope, "Serverstatus abrufen"],
  [
    mcpTaxScope,
    "Steuerjahre, Profilstatus und Beleg-Metadaten lesen, Einträge bearbeiten und Erklärungen mit ELSTER prüfen",
  ],
  ["offline_access", "Die Verbindung ohne erneute Anmeldung verlängern"],
]);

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

  const clientId = query.get("client_id");
  const scope = query.get("scope") ?? "";
  const redirectUri = URL.parse(query.get("redirect_uri") ?? "");
  const clientUrl = URL.parse(clientId ?? "");
  const origin = clientUrl?.protocol === "https:" ? clientUrl.origin : redirectUri?.origin;

  const { API_URL } = parseEnv(process.env);
  const endpoint = new URL("/api/auth/oauth2/public-client", API_URL);
  if (clientId) endpoint.searchParams.set("client_id", clientId);
  const response =
    clientId && query.has("sig") && scope && redirectUri
      ? await fetch(endpoint, { headers: { cookie: (await cookies()).toString() }, cache: "no-store" }).catch(
          () => null,
        )
      : null;
  if (response?.status === 401) redirect(`/login?${query}`);
  const client: { client_name?: string } | null = response?.ok ? await response.json() : null;

  return (
    <AuthScreen title="MCP-Zugriff freigeben">
      {client && origin ? (
        <>
          <p className="mt-2 text-muted-foreground">Diese Anwendung möchte sich mit deinem Tax-Tracker verbinden.</p>
          <div className="mt-6 border-y py-4">
            <p className="font-semibold break-all">{client.client_name || "MCP-Client"}</p>
            <p className="mt-1 text-sm break-all text-muted-foreground">
              {origin === "null" ? redirectUri?.protocol : origin}
            </p>
          </div>
          <h2 className="mt-6 text-sm font-semibold">Angefragte Berechtigungen</h2>
          <ul className="mt-2 mb-6 list-disc space-y-1 pl-5 text-sm text-muted-foreground">
            {[...new Set(scope.split(" ").filter(Boolean))].map((entry) => (
              <li className="break-all" key={entry}>
                {scopeLabels.get(entry) ?? entry}
              </li>
            ))}
          </ul>
          <ConsentActions oauthQuery={query.toString()} scope={scope} />
        </>
      ) : (
        <p className="mt-2 text-muted-foreground">
          Die Anfrage ist ungültig oder nicht mehr verfügbar. Starte die Verbindung in deiner Anwendung erneut.
        </p>
      )}
    </AuthScreen>
  );
}
