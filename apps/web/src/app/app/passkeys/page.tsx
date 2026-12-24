import { parseEnv } from "@tax-tracker/shared/env";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { PasskeyAddButton, PasskeyDeleteButton } from "@/components/app/passkey-actions";
import { ScreenHeader } from "@/components/app/screen";
import { getMe } from "@/lib/api";
import { formatDate } from "@/lib/format";

export const metadata: Metadata = { title: "Passkeys" };

const { API_URL, PASSKEYS_ENABLED } = parseEnv(process.env);

export default async function PasskeysPage() {
  if (!PASSKEYS_ENABLED) notFound();
  await getMe();
  const response = await fetch(new URL("/api/auth/passkey/list-user-passkeys", API_URL), {
    headers: { cookie: (await cookies()).toString() },
    cache: "no-store",
  });
  if (!response.ok) throw new Error("Die Passkeys konnten nicht geladen werden.");
  const passkeys: { id: string; name: string | null; createdAt: string }[] = await response.json();

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      <ScreenHeader
        title="Passkeys"
        subtitle="Mit einem Passkey meldest du dich per Fingerabdruck, Gesicht oder Geräte-PIN an. Deine anderen Anmeldewege bleiben bestehen."
      />
      {passkeys.length ? (
        <ul aria-label="Eingerichtete Passkeys" className="divide-y rounded-lg border bg-card">
          {passkeys.map(({ id, name, createdAt }) => (
            <li key={id} className="flex items-center justify-between gap-4 px-4 py-3 sm:px-5">
              <div className="min-w-0">
                <p className="truncate font-medium">{name ?? "Passkey"}</p>
                <p className="text-sm text-muted-foreground">Eingerichtet am {formatDate(createdAt.slice(0, 10))}</p>
              </div>
              <PasskeyDeleteButton id={id} label={name ?? "Passkey"} />
            </li>
          ))}
        </ul>
      ) : null}
      <PasskeyAddButton />
    </div>
  );
}
