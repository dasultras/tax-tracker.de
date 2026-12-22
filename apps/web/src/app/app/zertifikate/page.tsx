import { cn } from "cn";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { CertificateDeleteButton, CertificateUpload } from "@/components/app/certificate-upload";
import { EricNotice } from "@/components/app/eric-notice";
import { ScreenHeader, Surface, SurfaceTitle } from "@/components/app/screen";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { api, getMe } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { getRequestTime } from "@/lib/request-time";

export const metadata: Metadata = { title: "Zertifikate" };

const REGELN = [
  {
    titel: "Nie im Chat",
    text: "Datei und Passwort gibst du nur hier ein. Fragt dich ein Modell danach, gib sie nicht heraus.",
  },
  {
    titel: "Nur für die Übermittlung",
    text: "Das Zertifikat weist dich gegenüber ELSTER aus. Zum Erfassen und Prüfen brauchst du es nicht.",
  },
  {
    titel: "Woher du es bekommst",
    text: (
      <>
        Die Zertifikatsdatei erhältst du kostenlos mit einem Konto bei Mein ELSTER. Nach der Anmeldung fügst du unter
        Mein Benutzerkonto →{" "}
        <a
          className="underline underline-offset-4"
          href="https://www.elster.de/eportal/wizard/seq/loginoptionenverwalten_verwalten-1/uebersicht"
          target="_blank"
          rel="noreferrer"
        >
          Login-Optionen verwalten
        </a>{" "}
        eine weitere hinzu.
      </>
    ),
  },
] as const;

export default async function ZertifikatePage() {
  const [{ data, error }, me] = await Promise.all([api.api.v1.certificates.get(), getMe()]);
  if (error?.status === 401) redirect("/login");
  if (!data) throw new Error("Die Zertifikate konnten nicht geladen werden.");
  const now = getRequestTime().toISOString();

  return (
    <div className="flex flex-col gap-6">
      <ScreenHeader
        title="Zertifikate"
        subtitle="Dein ELSTER-Zertifikat für die Übermittlung. Datei und Passwort bleiben in der Web-App und gehen nie durch den Chat."
      />

      <div className="grid gap-6 lg:grid-cols-12 lg:items-start">
        <div className="flex min-w-0 flex-col gap-6 lg:col-span-8">
          {data.certificates.length ? (
            <div className="rounded-lg border bg-card">
              <Table className="text-base">
                <caption className="sr-only">Hochgeladene Zertifikate</caption>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead className="w-full pl-4 font-semibold text-muted-foreground sm:pl-5">
                      Bezeichnung
                    </TableHead>
                    <TableHead className="hidden font-semibold text-muted-foreground md:table-cell">
                      Hochgeladen
                    </TableHead>
                    <TableHead className="hidden font-semibold text-muted-foreground sm:table-cell">
                      Gültig bis
                    </TableHead>
                    <TableHead className="text-right font-semibold text-muted-foreground">Status</TableHead>
                    <TableHead className="pr-4 sm:pr-5">
                      <span className="sr-only">Aktionen</span>
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.certificates.map(({ id, label, test, validUntil, createdAt }) => {
                    const aktiv = validUntil > now;
                    return (
                      <TableRow key={id} className="hover:bg-transparent">
                        <TableCell className="w-full max-w-0 py-3.5 pl-4 whitespace-normal sm:pl-5">
                          <span className="block truncate font-mono text-sm font-medium">{label}</span>
                          <span className="mt-0.5 block text-sm text-muted-foreground">
                            {test ? "Testzertifikat, nur für Testübermittlungen" : "Persönliches Zertifikat"}
                            <span className="sm:hidden">, gültig bis {formatDate(validUntil.slice(0, 10))}</span>
                          </span>
                        </TableCell>
                        <TableCell className="hidden font-mono text-sm tabular-nums md:table-cell">
                          {formatDate(createdAt.slice(0, 10))}
                        </TableCell>
                        <TableCell className="hidden font-mono text-sm tabular-nums sm:table-cell">
                          {formatDate(validUntil.slice(0, 10))}
                        </TableCell>
                        <TableCell className="text-right">
                          <span className="inline-flex flex-wrap justify-end gap-1">
                            <span
                              className={cn(
                                "inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap",
                                aktiv ? "bg-success-subtle text-success" : "bg-muted text-muted-foreground",
                              )}
                            >
                              {aktiv ? "Aktiv" : "Abgelaufen"}
                            </span>
                            {test ? (
                              <span className="inline-flex rounded-full bg-accent-subtle px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap text-accent-subtle-foreground">
                                Test
                              </span>
                            ) : null}
                          </span>
                        </TableCell>
                        <TableCell className="pr-4 sm:pr-5">
                          <CertificateDeleteButton id={id} label={label} />
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          ) : (
            <Surface>
              <p className="font-semibold">Noch kein Zertifikat hochgeladen</p>
              <p className="mt-1 text-muted-foreground">
                Zum Erfassen und Prüfen brauchst du keins. Für die Übermittlung an ELSTER lädst du hier deine
                Zertifikatsdatei hoch.
              </p>
            </Surface>
          )}

          {me.ericNoticeAcknowledged ? (
            <Surface aria-labelledby="upload-titel">
              <SurfaceTitle id="upload-titel">Neues Zertifikat hochladen</SurfaceTitle>
              <CertificateUpload />
            </Surface>
          ) : (
            <EricNotice accountId={me.id} />
          )}
        </div>

        <dl className="flex flex-col gap-5 lg:col-span-4 lg:pt-2">
          {REGELN.map((regel) => (
            <div key={regel.titel} className="border-t pt-4 first:border-t-0 first:pt-0">
              <dt className="font-semibold">{regel.titel}</dt>
              <dd className="mt-1 text-base leading-relaxed text-muted-foreground">{regel.text}</dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
}
