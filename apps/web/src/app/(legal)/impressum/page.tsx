import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { loadLegalConfig } from "@/lib/legal";

export const metadata: Metadata = {
  title: "Impressum",
  description: "Impressum und Anbieterkennzeichnung von Tax-Tracker.",
  robots: { index: false, follow: true },
};

export default async function ImpressumPage() {
  const legal = await loadLegalConfig();
  if (legal.status === "unconfigured") notFound();

  if (legal.status === "invalid") {
    return (
      <>
        <h1>Impressum</h1>
        <p className="legal-callout">Die Anbieterangaben dieser Instanz sind noch nicht vollständig eingerichtet.</p>
      </>
    );
  }

  const { config } = legal;

  return (
    <>
      <h1>Impressum</h1>

      <h2>Angaben gemäß § 18 Abs. 1 MStV</h2>
      <address>
        {config.name}
        <br />
        {config.street}
        <br />
        {config.postalCode} {config.city}
        <br />
        {config.country}
      </address>

      <h2>Kontakt</h2>
      <p>
        E-Mail: <a href={`mailto:${config.email}`}>{config.email}</a>
        {config.phone && (
          <>
            <br />
            Telefon: <a href={`tel:${config.phone.href}`}>{config.phone.display}</a>
          </>
        )}
      </p>

      <h2>Hinweis zum Projekt</h2>
      <p>
        Tax-Tracker ist ein privates, nicht-kommerzielles Softwareprojekt und kein Gewerbe. Es leistet keine
        Steuerberatung im Sinne des StBerG, sondern erfasst, berechnet und prüft deine Angaben nach festen Regeln.
      </p>
    </>
  );
}
