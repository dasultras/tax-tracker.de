import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { EricPrivacyInformation } from "@/components/eric-privacy-information";
import { getSignInMethods } from "@/lib/api";
import { loadLegalConfig } from "@/lib/legal";

export const metadata: Metadata = {
  title: "Datenschutzerklärung",
  description: "Informationen zur Verarbeitung personenbezogener Daten bei Tax-Tracker.",
  robots: { index: false, follow: true },
};

export default async function DatenschutzPage() {
  const legal = await loadLegalConfig();
  if (legal.status === "unconfigured") notFound();

  if (legal.status === "invalid") {
    return (
      <>
        <h1>Datenschutzerklärung</h1>
        <p className="legal-callout">Die Anbieterangaben dieser Instanz sind noch nicht vollständig eingerichtet.</p>
      </>
    );
  }

  const { config } = legal;
  const { providers, passkeyRpId, oidcUnavailable } = await getSignInMethods();
  const providerDetails: Record<string, ReactNode> = {
    google: (
      <>
        Google Ireland Limited (Irland), siehe{" "}
        <a href="https://policies.google.com/privacy?hl=de">Datenschutzerklärung von Google</a>
      </>
    ),
    apple: (
      <>
        Apple Distribution International Limited (Irland), siehe{" "}
        <a href="https://www.apple.com/legal/privacy/de-ww/">Datenschutzrichtlinie von Apple</a>
      </>
    ),
    oidc: config.oidcProvider ?? "Identity Provider dieser Instanz",
  };

  return (
    <>
      <h1>Datenschutzerklärung</h1>

      <h2>1. Verantwortlicher</h2>
      <address>
        {config.name}
        <br />
        {config.street}
        <br />
        {config.postalCode} {config.city}
        <br />
        {config.country}
        <br />
        E-Mail: <a href={`mailto:${config.email}`}>{config.email}</a>
        {config.phone && (
          <>
            <br />
            Telefon: <a href={`tel:${config.phone.href}`}>{config.phone.display}</a>
          </>
        )}
      </address>

      <h2>2. Bereitstellung der Website und Hosting</h2>
      <p>
        Beim Aufruf der Website verarbeitet der Server technisch notwendige Verbindungsdaten (IP-Adresse, Zeitpunkt,
        aufgerufene Adresse, Browserkennung), um die Seite auszuliefern und den Betrieb abzusichern (Art. 6 Abs. 1 lit.
        f DSGVO). Tax-Tracker speichert die IP-Adresse nicht; die strukturierten API-Protokolle enthalten nur Methode,
        Pfad, Statuscode und Dauer einer Anfrage, keine IP-Adressen, Anfrageinhalte oder Steuerdaten.
      </p>
      {config.hoster && (
        <p>
          Website und Daten liegen auf Servern von {config.hoster}. Der Hoster verarbeitet sie in meinem Auftrag
          (Auftragsverarbeitung nach Art. 28 DSGVO).
        </p>
      )}
      {config.cloudflare && (
        <>
          <h3>Cloudflare</h3>
          <p>
            Alle Anfragen laufen über Cloudflare, Inc. (USA). Cloudflare beendet die TLS-Verschlüsselung, leitet
            Anfragen als Reverse Proxy weiter und wehrt Angriffe wie DDoS ab. Dabei verarbeitet Cloudflare die
            Verbindungsdaten und technisch auch die übertragenen Inhalte in meinem Auftrag (Art. 6 Abs. 1 lit. f, Art.
            28 DSGVO). Die Übermittlung in die USA stützt sich auf das EU-US Data Privacy Framework, unter dem
            Cloudflare zertifiziert ist (Art. 45 DSGVO), und ergänzend auf Standardvertragsklauseln (Art. 46 DSGVO).
            Details stehen in der{" "}
            <a href="https://www.cloudflare.com/privacypolicy/">Datenschutzerklärung von Cloudflare</a>.
          </p>
        </>
      )}
      <p>
        Schriften liefert der Server selbst aus; Font-Dienste Dritter, Analyse- oder Tracking-Werkzeuge gibt es nicht.
      </p>

      <h2>3. Cookies</h2>
      <p>
        Die öffentliche Startseite setzt keine Cookies. Erst bei der Anmeldung und im geschützten Bereich setzt
        Tax-Tracker technisch notwendige Session- und OAuth-Cookies (§ 25 Abs. 2 Nr. 2 TDDDG, Art. 6 Abs. 1 lit. b
        DSGVO), für die keine Einwilligung nötig ist.
        {config.cloudflare &&
          " Cloudflare kann zur Abwehr automatisierter Angriffe ein ebenfalls notwendiges Sicherheits-Cookie setzen."}
      </p>

      <h2>4. Geschützter Bereich, Anmeldung und MCP (nur freigegebene Konten)</h2>
      <p>
        Web-App (<code>/app</code>) und MCP-Schnittstelle (<code>/mcp</code>) stehen nur freigegebenen Konten offen,
        festgelegt über eine Allowlist oder die Zugriffsregeln des Identity Providers.
      </p>

      <h3>Anmeldung</h3>
      <p>
        Wenn du dich über einen externen Anbieter anmeldest, erfährt er, dass du Tax-Tracker nutzt. Er verarbeitet deine
        Anmeldung in eigener Verantwortung.
      </p>
      {!providers && <p>Die Liste der Anmeldedienste ist gerade nicht abrufbar.</p>}
      {providers && (providers.length > 0 || oidcUnavailable) && (
        <ul>
          {providers.map(({ id, name }) => (
            <li key={id}>{providerDetails[id] ?? name}</li>
          ))}
          {oidcUnavailable && <li>{providerDetails.oidc}</li>}
        </ul>
      )}
      <p>
        Vom Anbieter erhält Tax-Tracker deinen Namen, deine bestätigte E-Mail-Adresse, ein Profilbild, falls hinterlegt,
        und die Tokens der Anmeldung (Art. 6 Abs. 1 lit. b DSGVO). Zu jeder Sitzung speichert Tax-Tracker ein
        Session-Token, den Ablaufzeitpunkt und die Browserkennung, aber keine IP-Adresse. Eine Sitzung endet mit der
        Abmeldung oder 7 Tage nach der letzten Nutzung.
      </p>
      {passkeyRpId && (
        <p>
          Richtest du einen Passkey ein, speichert Tax-Tracker den optionalen Namen, den öffentlichen Schlüssel, eine
          Kennung, die Art des Geräts oder Passwortmanagers und den Zeitpunkt (Art. 6 Abs. 1 lit. b DSGVO).
          Fingerabdruck, Gesicht und PIN verlassen dein Gerät nicht. Du kannst Passkeys jederzeit im Kontomenü löschen.
        </p>
      )}

      <h3>Deine Steuerdaten</h3>
      <p>Für deine Steuererklärung speichert Tax-Tracker, was du erfasst (Art. 6 Abs. 1 lit. b DSGVO):</p>
      <ul>
        <li>
          Profil mit Identität, Adresse, Steuer- und Identifikationsnummer, Bankverbindung und Religionszugehörigkeit:
          mit AES-256-GCM verschlüsselt in der Datenbank.
        </li>
        <li>Belege: mit AES-256-GCM verschlüsselt im konfigurierten Datei- oder Objektspeicher.</li>
        <li>
          Steuerjahre, Einträge mit Beträgen und Kategorien, Beleg-Metadaten, Arbeitskalender (Regeln und Ausnahmen) und
          um Profilwerte bereinigte Prüfergebnisse: in der Datenbank (SQLite).
        </li>
      </ul>
      <p>
        Religionszugehörigkeit, Kirchensteuer, Gewerkschaftsbeiträge, Parteispenden und Krankheitstage im
        Arbeitskalender können besondere Kategorien personenbezogener Daten offenbaren (Art. 9 Abs. 1 DSGVO). Diese
        Angaben sind freiwillig und werden im geschützten Bereich nur verarbeitet, wenn du sie selbst erfasst oder über
        die MCP-Freigabe ausdrücklich freigibst (Art. 9 Abs. 2 lit. a DSGVO); du kannst sie jederzeit wieder löschen.
      </p>
      <p>Deine Daten bleiben gespeichert, bis du sie löschst oder die Löschung deines Kontos verlangst.</p>

      <h3>Adresssuche im Profil</h3>
      <p>
        Nutzt du im Profil das Feld „Adresse suchen“, sendet der Server deine Eingabe ohne Hausnummer an die OpenPLZ API
        (openplzapi.org), ein offenes Straßen- und Postleitzahlenverzeichnis, und zeigt dir passende Anschriften als
        Vorschläge (Art. 6 Abs. 1 lit. b DSGVO). Findet die OpenPLZ API nichts oder ist sie nicht erreichbar, sendet der
        Server deine vollständige Eingabe an den öffentlichen Geocoding-Dienst Photon von komoot (photon.komoot.io), der
        auf Daten von OpenStreetMap beruht. Beide Dienste erhalten nur den Suchtext, nicht deine IP-Adresse und keinen
        Bezug zu deinem Konto. Tax-Tracker speichert und protokolliert die Suchbegriffe nicht. Die Suche ist freiwillig;
        du kannst deine Anschrift auch selbst eingeben.
      </p>

      <h3>Entfernungsberechnung (Wege zur Arbeit)</h3>
      <p>
        Beim Speichern deines Profils berechnet unser Server automatisch fehlende oder geänderte Arbeitswege.
        Standardmäßig sendet er die Anschriften von Wohnort und Tätigkeitsstätte an Photon von komoot (photon.komoot.io)
        und die Koordinaten für den Streckenvorschlag an FOSSGIS Valhalla (valhalla1.openstreetmap.de). Beide Dienste
        nutzen OpenStreetMap und erhalten weder die IP-Adresse deines Geräts noch Angaben zu deinem Konto.
      </p>
      <p>
        Wir speichern die vollen Kilometer mit den zugehörigen Adresskennungen und einem Prüfwert verschlüsselt im
        Profil (Klasse B). Wenn du eine Anschrift änderst oder löschst oder sich die Zeiträume nicht mehr überschneiden,
        entfällt der alte Vorschlag. Die Koordinaten bleiben nur während der Berechnung im Arbeitsspeicher. Wir
        protokollieren weder Anschriften noch Koordinaten oder Entfernungen.
      </p>
      <p>
        MCP kann diese Vorschläge weder abrufen noch berechnen lassen. Erst wenn du einen Arbeitsweg als Eintrag
        speicherst, ist dessen Kilometerzahl über MCP verfügbar.
      </p>

      <h3>ELSTER-Prüfung und Übermittlung</h3>
      <p>
        ERiC prüft deine Angaben und erstellt die PDF-Vorschau in einem getrennten Dienst auf dem Server dieser Instanz.
        Bei der Prüfung und Vorschau wird deine Erklärung nicht an die Finanzverwaltung übermittelt. Der Server
        speichert die PDF-Vorschau nicht dauerhaft.
      </p>
      <p>
        Erst wenn du eine Übermittlung in der Web-App separat bestätigst, sendet ERiC die Erklärung verschlüsselt an
        ELSTER. Eine Testübermittlung geht an den ELSTER-Testserver und gilt nicht als Abgabe. Dein hochgeladenes
        ELSTER-Zertifikat wird verschlüsselt gespeichert. Das Passwort verarbeitet der Dienst nur für den jeweiligen
        Vorgang im Arbeitsspeicher. Nach der Übermittlung speichert Tax-Tracker die Vorgangskennung in der Datenbank und
        das Übertragungsprotokoll als verschlüsseltes PDF.
      </p>
      <p>
        Wenn du in der Web-App „Vorausgefüllte Steuererklärung (Abruf von Bescheinigungen)“ nutzt, sendet ERiC deine
        Steuer-ID und das Steuerjahr an ELSTER und meldet sich mit deinem Zertifikat an. Schaltest du den Abruf dort
        ein, gilt das für dein ELSTER-Konto. ELSTER liefert, was Arbeitgeber, Krankenkassen und Behörden über dich
        gemeldet haben. Tax-Tracker zeigt dir diese Bescheinigungen als Vorschau und speichert nur die Werte, die du
        übernimmst. Sie sind danach normale Einträge und auch über MCP abrufbar.
      </p>
      <p>
        Vor dem Speichern des Profils und der ersten ERiC-Nutzung bestätigst du die Kenntnisnahme der Hinweise zu
        Arbeitswegen und ERiC. Zu deinem Konto speichert Tax-Tracker die bestätigte Fassung und den Zeitpunkt. Bei einer
        neuen Fassung ist eine erneute Bestätigung erforderlich. Die Bestätigung löst keine Übermittlung aus.
      </p>
      <EricPrivacyInformation />

      <h3>MCP und KI-Clients</h3>
      <p>
        Über MCP (OAuth 2.1) verbindest du einen KI-Client wie Claude oder ChatGPT. Tax-Tracker speichert dazu die
        Registrierung des Clients, deine Freigabe und die ausgegebenen Tokens. Je nach Freigabe kann der Client
        Steuerjahre, Jahreswerte, Einträge und Beleg-Metadaten abrufen, auch Angaben zu Kirchensteuer,
        Gewerkschaftsbeiträgen und Spenden (Art. 6 Abs. 1 lit. b, Art. 9 Abs. 2 lit. a DSGVO).
      </p>
      <p>
        Der Profilstatus zeigt, welche Bereiche und Felder ausgefüllt sind. Der Client erfährt auch, ob du ein gültiges
        persönliches ELSTER-Zertifikat hinterlegt und die aktuellen ELSTER-Datenschutzhinweise bestätigt hast. Für jeden
        Wohnort erhält der Client eine neutrale Bezeichnung, eine Kennung und den Zeitraum, für jede Tätigkeitsstätte
        die Kennung, den KI-Namen und den Beschäftigungszeitraum. Dein Name, Anschriften, Steuernummer, Steuer-ID, IBAN,
        Zertifikat, Passwort und Belegdateien sind über MCP nicht abrufbar.
      </p>
      <p>
        Der Arbeitskalender liefert Regeln, Ausnahmen (auch Urlaubs- und Krankheitstage) und die Anzahl der
        Homeoffice-Tage. Für jede Tätigkeitsstätte und Strecke erhält der Client die Anzahl der Fahrtage sowie das Datum
        der ersten und letzten Fahrt. Die Feiertagsliste bleibt privat. Mit Schreibzugriff kann der Client Regeln und
        Ausnahmen anlegen und löschen, Einträge und Jahresangaben bearbeiten und die ELSTER-Prüfung starten. Die
        Übermittlung bestätigst du separat in der Web-App.
      </p>
      <p>
        Was der Client abruft und was du im Chat schreibst oder als Datei anhängst, verarbeitet der Anbieter des
        KI-Clients in eigener Verantwortung nach seiner Datenschutzerklärung, nicht Tax-Tracker.
      </p>

      <h2>5. Kontaktaufnahme</h2>
      <p>
        Schreibst du mir eine E-Mail{config.phone && " oder rufst du an"}, verarbeite ich deine Angaben, um dein
        Anliegen zu bearbeiten (Art. 6 Abs. 1 lit. f DSGVO). Danach lösche ich sie, sofern keine gesetzliche
        Aufbewahrungspflicht besteht.
      </p>

      <h2>6. Deine Rechte</h2>
      <p>
        Du hast das Recht auf Auskunft, Berichtigung, Löschung, Einschränkung der Verarbeitung und Datenübertragbarkeit
        (Art. 15–20 DSGVO). Erteilte Einwilligungen kannst du jederzeit mit Wirkung für die Zukunft widerrufen (Art. 7
        Abs. 3 DSGVO), etwa indem du die Angaben löschst. Die Löschung deines Kontos samt aller Daten verlangst du per
        E-Mail. Außerdem kannst du dich bei einer Datenschutzaufsichtsbehörde beschweren (Art. 77 DSGVO).
      </p>

      <section aria-labelledby="widerspruch-titel" className="legal-callout">
        <h2 id="widerspruch-titel">Widerspruchsrecht nach Art. 21 DSGVO</h2>
        <p>
          Verarbeite ich Daten auf Grundlage berechtigter Interessen (Art. 6 Abs. 1 lit. f DSGVO), kannst du dem aus
          Gründen, die sich aus deiner besonderen Situation ergeben, jederzeit widersprechen. Ich verarbeite die Daten
          dann nicht mehr, es sei denn, ich weise zwingende schutzwürdige Gründe nach, die deine Interessen, Rechte und
          Freiheiten überwiegen, oder die Verarbeitung dient der Geltendmachung, Ausübung oder Verteidigung von
          Rechtsansprüchen.
        </p>
      </section>

      <hr />
      <p className="legal-note">Stand: Dezember 2026</p>
    </>
  );
}
