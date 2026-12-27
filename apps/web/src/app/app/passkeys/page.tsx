import { parseEnv } from "@tax-tracker/shared/env";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { PasskeyForm, PasskeyDeleteButton } from "@/components/app/passkey-actions";
import { ScreenHeader } from "@/components/app/screen";
import { getMe } from "@/lib/api";

export const metadata: Metadata = { title: "Passkeys" };

const { API_URL } = parseEnv(process.env);
const timestamp = new Intl.DateTimeFormat("de-DE", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Europe/Berlin",
});

export default async function PasskeysPage() {
  const { passkeyRpId } = await getMe();
  if (!passkeyRpId) notFound();
  const response = await fetch(new URL("/api/auth/passkey/list-user-passkeys", API_URL), {
    headers: { cookie: (await cookies()).toString() },
    cache: "no-store",
  });
  if (!response.ok) throw new Error("Die Passkeys konnten nicht geladen werden.");
  const passkeys: { id: string; name: string | null; createdAt: string | null }[] = await response.json();

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      <ScreenHeader
        title="Passkeys"
        subtitle="Mit einem Passkey meldest du dich per Fingerabdruck, Gesicht oder Geräte-PIN an. Deine anderen Anmeldewege bleiben bestehen."
      />
      {passkeys.length ? (
        <ul aria-label="Eingerichtete Passkeys" className="divide-y rounded-lg border bg-card">
          {passkeys.map(({ id, name, createdAt }) => {
            const title = name?.trim() || "Passkey";
            const date = createdAt && timestamp.format(new Date(createdAt));
            const details = [date, `#${id.slice(-6)}`].filter(Boolean).join(" · ");
            return (
              <li key={id} className="flex items-center justify-between gap-4 px-4 py-3 sm:px-5">
                <div className="min-w-0">
                  <p className="font-medium wrap-anywhere">{title}</p>
                  <p className="text-sm text-muted-foreground tabular-nums">{details}</p>
                </div>
                <PasskeyDeleteButton id={id} label={`${title} (${details})`} />
              </li>
            );
          })}
        </ul>
      ) : null}
      <PasskeyForm rpId={passkeyRpId} />
    </div>
  );
}
